// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { describeFrame, finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { printTypographyPatch } from "@/lib/validation/print-typography";
import { EXACT_COPY_SAVE_REASON } from "@/lib/cards/exact-copy";
import dungeonData from "../scryfall/fixtures/dungeon-printings.json";
import importPrintings from "../scryfall/fixtures/import-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 3 — an imported dungeon through the real CardCreatorForm: it
// lands on the dungeon kind and frame in its printing's stone, opens with
// its rooms in the room editor (#920), and while untouched is an exact copy
// — Save says so and offers the real card for a deck, as every import's
// does (TODO 4.86 PR 5: a dungeon joins a deck, with the deck's dungeons),
// and the save's claim is `import_unchanged: true`. A stone that isn't
// published moves to one that is, said once in the stone's words; with no
// stone published the kind keeps the current frame, as an emblem's does.
// The import dialog is a stub that hands the form the route's payload.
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
// (The exact-copy notice's deck picker: never opened here.)
vi.mock("@/lib/decks/membership-actions", () => ({ getDeckPickerDataAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/lib/decks/add-actions", () => ({ addToDeckAction: vi.fn() }));
const importer = vi.hoisted(() => ({ payload: null as unknown }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: ({ onImport }: { onImport: (payload: unknown) => unknown }) => (
    <button type="button" onClick={() => onImport(importer.payload)}>
      test: import
    </button>
  ),
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { frameStyle?: { template?: string; dungeonTone?: string } }) => (
    <div
      data-testid="card-preview"
      data-template={props.frameStyle?.template ?? ""}
      data-tone={props.frameStyle?.dungeonTone ?? ""}
    />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const ART = "https://example.supabase.co/storage/v1/object/public/card-art/u/imported.png";
const M15 = ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey("m15", k));
const tones = (...keys: string[]) => keys.map((k) => frameComboKey("dungeon", k));
const ALL_TONES = tones("c", "u", "g", "b");

type Raw = { set: string; collector_number: string };
const dungeons = (dungeonData as { printings: Raw[] }).printings;
const dungeon = (set: string, cn: string): ScryfallCard =>
  scryfallCardSchema.parse(structuredClone(dungeons.find((c) => c.set === set && c.collector_number === cn)));

/** What /api/scryfall/named sends: the mapped patch, finalized. */
function payloadOf(card: ScryfallCard, verified: readonly string[], importedArtUrl: string | null = null) {
  return {
    patch: JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(verified)))),
    importedArtUrl,
    source: { name: card.name, scryfallUri: null },
  };
}

function renderForm(verified: readonly string[]) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={[...verified]}
    />,
  );
}

async function importPayload(payload: unknown) {
  importer.payload = payload;
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "test: import" }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const preview = () => screen.getAllByTestId("card-preview")[0]!.dataset;
const goTo = async (step: string) => {
  await act(async () => {
    fireEvent.click(screen.getAllByTitle(`Go to ${step}`)[0]!);
  });
};
const roomNames = () => screen.getAllByRole("textbox", { name: "Name" }).map((el) => (el as HTMLInputElement).value);
const infos = () => toast.info.mock.calls.map((call) => String(call[0]));

async function submitDraft() {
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

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "44444444-4444-4444-8444-444444444444", slug: "imported" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
  importer.payload = null;
});

describe.each([
  ["tafr", "21", "Lost Mine of Phandelver", "", 7],
  ["tafr", "20", "Dungeon of the Mad Mage", "slate", 9],
  ["oafr", "22", "Tomb of Annihilation", "moss", 5],
  ["tclb", "20", "Undercity", "amethyst", 9],
] as const)("%s #%s %s, every stone published", (set, cn, title, tone, rooms) => {
  it("lands on the dungeon frame in its stone and opens with its rooms in the editor", async () => {
    const card = dungeon(set, cn);
    renderForm([...M15, ...ALL_TONES]);
    await importPayload(payloadOf(card, [...M15, ...ALL_TONES]));
    expect(preview().template).toBe("dungeon");
    expect(preview().tone).toBe(tone);
    // No word about the frame: it is the printing's (Undercity says its
    // face alone, in a dungeon's words).
    expect(infos()).toEqual(
      title === "Undercity"
        ? ["Undercity // The Initiative is a dungeon with a reminder card on its back — PipGlyph imported the dungeon, Undercity."]
        : [],
    );
    await goTo("Text & stats");
    const levels = screen.getAllByTestId("dungeon-level");
    expect(levels.length).toBeGreaterThan(1);
    const names = roomNames();
    expect(names).toHaveLength(rooms);
    // Oracle's rooms, as the card prints them (curly apostrophes — print
    // typography, as every import lands); Undercity's first line is its
    // entry line (PR 4), in the Entry line box, never a room.
    const printed = (printTypographyPatch(mapScryfallToFormPatch(card)).rules_text ?? "").split("\n");
    const roomLines = title === "Undercity" ? printed.slice(1) : printed;
    expect(names).toEqual(expect.arrayContaining(roomLines.map((line) => line.split(" — ")[0]!)));
    expect(names).toHaveLength(roomLines.length);
    const entryBox = screen.getByRole("textbox", { name: "Entry line" });
    expect(entryBox.textContent).toBe(title === "Undercity" ? "You can’t enter this dungeon unless you “venture into Undercity.”" : "");
  });

  it("untouched, it is an exact copy: Save says so and offers the real card for a deck (PR 5) — and the claim is import_unchanged", async () => {
    const card = dungeon(set, cn);
    renderForm([...M15, ...ALL_TONES]);
    await importPayload(payloadOf(card, [...M15, ...ALL_TONES]));
    expect(screen.getByText(EXACT_COPY_SAVE_REASON)).toBeTruthy();
    expect(screen.getByTestId("exact-copy-notice")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Add the real card to a deck/ })).toBeTruthy();
    const sent = await submitDraft();
    expect(sent.import_unchanged).toBe(true);
    expect(sent.source_scryfall_id).toBe(card.id);
    expect(sent.card_type).toBe("dungeon");
    expect(sent.color_identity).toEqual(["colorless"]);
    expect((sent.frame_style as { template: string; dungeonTone?: string }).template).toBe("dungeon");
    expect((sent.frame_style as { dungeonTone?: string }).dungeonTone ?? "").toBe(tone);
    expect(sent.rules_text).toBe(printTypographyPatch(mapScryfallToFormPatch(card)).rules_text);
    expect(sent.art_url ?? null).toBeNull();
    expect(sent.deck_id ?? null).toBeNull();
  });
});

describe("Undercity keeps its entry line (PR 4, reconciled with #921)", () => {
  const ENTRY = "You can’t enter this dungeon unless you “venture into Undercity.”";

  it("lands exact on the dungeon frame in Amethyst with no chooser and no gap — the entry line drawn on the stone, the nine rooms under it", async () => {
    const card = dungeon("tclb", "20");
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(tones("b")));
    expect(patch.frame_match?.status).toBe("exact");
    expect(patch.frame_match?.signature).toBe("dungeon/2015");
    renderForm([...M15, ...tones("b")]);
    await importPayload(payloadOf(card, [...M15, ...tones("b")]));
    expect(preview().template).toBe("dungeon");
    expect(preview().tone).toBe("amethyst");
    // No word about the frame — only the face it left (the reminder card).
    expect(infos()).toEqual(["Undercity // The Initiative is a dungeon with a reminder card on its back — PipGlyph imported the dungeon, Undercity."]);
    await goTo("Text & stats");
    expect(screen.getByRole("textbox", { name: "Entry line" }).textContent).toBe(ENTRY);
    expect(roomNames()).toHaveLength(9);
    // The box shows no "would read as a room" note: it IS the entry line.
    expect(document.body.textContent).not.toMatch(/has no way out|can’t hold a spaced dash/);
  });

  it("untouched — the Entry line box entered and left included — it is an exact copy, and saves Oracle's whole text as print sets it", async () => {
    const card = dungeon("tclb", "20");
    renderForm([...M15, ...tones("b")]);
    await importPayload(payloadOf(card, [...M15, ...tones("b")]));
    await goTo("Text & stats");
    const box = screen.getByRole("textbox", { name: "Entry line" });
    await act(async () => {
      box.focus();
      fireEvent.focus(box);
    });
    await act(async () => {
      fireEvent.blur(box);
      box.blur();
    });
    expect(screen.getByText(EXACT_COPY_SAVE_REASON)).toBeTruthy();
    const sent = await submitDraft();
    expect(sent.import_unchanged).toBe(true);
    const lines = String(sent.rules_text).split("\n");
    expect(lines[0]).toBe(ENTRY);
    expect(lines).toHaveLength(10);
    expect(sent.rules_text).toBe(printTypographyPatch(mapScryfallToFormPatch(card)).rules_text);
  });

  it("customized from its printing (/create?printing=…): the same whole text, entry line first", async () => {
    const card = dungeon("tclb", "20");
    stubPrefillFetch(card, [...M15, ...tones("b")]);
    render(
      <CardCreatorForm
        mode="create"
        userId={USER}
        ownerUsername="tester"
        gameSystems={GAME_SYSTEMS}
        aiConfigured
        verifiedFrameKeys={[...M15, ...tones("b")]}
        printingPrefill={{ scryfallId: card.id, name: card.name, collectionRowId: null }}
      />,
    );
    await waitFor(() => expect(preview().template).toBe("dungeon"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(preview().tone).toBe("amethyst");
    const sent = await submitDraft();
    expect(sent.import_unchanged).toBe(true);
    expect(String(sent.rules_text).split("\n")[0]).toBe(ENTRY);
    expect(sent.rules_text).toBe(printTypographyPatch(mapScryfallToFormPatch(card)).rules_text);
  });
});

describe("a stone that isn't published", () => {
  it("Mad Mage with only Stone published: the dungeon in Stone, said once in the stone's words", async () => {
    renderForm([...M15, ...tones("c")]);
    await importPayload(payloadOf(dungeon("tafr", "20"), [...M15, ...tones("c")]));
    expect(preview().template).toBe("dungeon");
    expect(preview().tone).toBe("stone");
    expect(infos()).toEqual(["Slate isn't available yet — switched the stone to Stone."]);
    // Not the printing's look any more, but still the import's: an exact
    // copy until the maker changes something.
    expect(screen.getByText(EXACT_COPY_SAVE_REASON)).toBeTruthy();
  });

  it("no stone published (production before the ticks): the card type changes, the frame stays — as an emblem's", async () => {
    renderForm(M15);
    await importPayload(payloadOf(dungeon("tafr", "22"), M15));
    expect(preview().template).toBe("m15");
    expect(infos()).toEqual([
      "That card type's frames aren't published yet — keeping the current frame.",
      `${describeFrame("dungeon")} isn't available in Moss yet — kept the current frame.`,
    ]);
    // The frame request is logged: the dungeon frame, not yet verified.
    expect(actions.recordFrameRequestAction).toHaveBeenCalledWith(
      expect.objectContaining({ signature: "dungeon/2015", status: "nearest", cause: "unverified" }),
    );
  });
});

describe("Baldur's Gate Wilderness (unsupported: its paths are only printed)", () => {
  it("imports on the dungeon frame in the default stone, logged as unsupported; its rooms make no map, so it never saves as it is", async () => {
    renderForm([...M15, ...ALL_TONES]);
    const card = dungeon("tclb", "0");
    await importPayload(payloadOf(card, [...M15, ...ALL_TONES]));
    expect(preview().template).toBe("dungeon");
    expect(preview().tone).toBe("");
    expect(actions.recordFrameRequestAction).toHaveBeenCalledWith(
      expect.objectContaining({ signature: "dungeon/unmapped", status: "unsupported", cause: "missing" }),
    );
    // Untouched: an exact copy.
    expect(screen.getByText(EXACT_COPY_SAVE_REASON)).toBeTruthy();
  });
});

describe("a dungeon imports no picture", () => {
  it("a new card's earlier picture gives way to the stone floor", async () => {
    renderForm([...M15, ...ALL_TONES]);
    const elves = scryfallCardSchema.parse(structuredClone((importPrintings as Record<string, unknown>)["dom-168"]));
    await importPayload(payloadOf(elves, [...M15, ...ALL_TONES], ART));
    await importPayload(payloadOf(dungeon("tafr", "21"), [...M15, ...ALL_TONES]));
    const sent = await submitDraft();
    expect(sent.card_type).toBe("dungeon");
    expect(sent.art_url ?? null).toBeNull();
    expect(sent.import_unchanged).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The #921 review's fix round.
// ---------------------------------------------------------------------------

/** The fetch a prefill makes: the route's payload for `card`, and a picture
 *  from the import-art route — which a dungeon never asks for. */
function stubPrefillFetch(card: ScryfallCard, verified: readonly string[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith("/api/scryfall/named")) {
      const { patch } = payloadOf(card, verified);
      return new Response(JSON.stringify({ ok: true, card: { name: card.name, scryfall_uri: null }, patch }), { status: 200 });
    }
    if (url.startsWith("/api/scryfall/import-art")) {
      return new Response(JSON.stringify({ ok: true, publicUrl: ART }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("a dungeon customized from its printing (/create?printing=…) imports no picture either", () => {
  it("never asks the import-art route for Tomb of Annihilation's map, and lands with no picture", async () => {
    const card = dungeon("tafr", "22");
    const fetchMock = stubPrefillFetch(card, [...M15, ...ALL_TONES]);
    render(
      <CardCreatorForm
        mode="create"
        userId={USER}
        ownerUsername="tester"
        gameSystems={GAME_SYSTEMS}
        aiConfigured
        verifiedFrameKeys={[...M15, ...ALL_TONES]}
        printingPrefill={{ scryfallId: card.id, name: card.name, collectionRowId: null }}
      />,
    );
    await waitFor(() => expect(preview().template).toBe("dungeon"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(preview().tone).toBe("moss");
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.startsWith("/api/scryfall/named"))).toBe(true);
    expect(urls.filter((url) => url.startsWith("/api/scryfall/import-art"))).toEqual([]);
    const sent = await submitDraft();
    expect(sent.card_type).toBe("dungeon");
    expect(sent.art_url ?? null).toBeNull();
    expect(sent.import_unchanged).toBe(true);
  });

  it("an ordinary printing still brings its art (the prefill's rule for every other card)", async () => {
    const elves = scryfallCardSchema.parse(structuredClone((importPrintings as Record<string, unknown>)["dom-168"]));
    const fetchMock = stubPrefillFetch(elves, M15);
    render(
      <CardCreatorForm
        mode="create"
        userId={USER}
        ownerUsername="tester"
        gameSystems={GAME_SYSTEMS}
        aiConfigured
        verifiedFrameKeys={M15}
        printingPrefill={{ scryfallId: elves.id, name: elves.name, collectionRowId: null }}
      />,
    );
    await waitFor(() =>
      expect(fetchMock.mock.calls.map((call) => String(call[0])).filter((url) => url.startsWith("/api/scryfall/import-art"))).toHaveLength(1),
    );
  });
});

/** The Card step's Stone row, opened, and one of its chips picked as a
 *  maker picks it (a pointer press first: the import's settle window ends
 *  on a real gesture). */
async function pickStone(label: string) {
  if (!screen.queryByTestId("dungeon-tone")) await goTo("Card");
  const section = screen.getByTestId("dungeon-tone") as HTMLDetailsElement;
  section.open = true;
  const group = screen.getByRole("radiogroup", { name: "Dungeon stone" });
  const chip = within(group).getAllByRole("radio").find((el) => el.textContent?.startsWith(label))!;
  await act(async () => {
    fireEvent.pointerDown(chip);
    fireEvent.mouseDown(chip);
    fireEvent.click(chip);
  });
}

describe("the stone picked back is no edit (the #883 H2 rule for the dungeon's tone)", () => {
  it("Lost Mine of Phandelver (Stone): Slate, then Stone again — still the untouched import", async () => {
    renderForm([...M15, ...ALL_TONES]);
    await importPayload(payloadOf(dungeon("tafr", "21"), [...M15, ...ALL_TONES]));
    await pickStone("Slate");
    expect(preview().tone).toBe("slate");
    expect(screen.queryByText(EXACT_COPY_SAVE_REASON)).toBeNull();
    await pickStone("Stone");
    expect(preview().tone).toBe("stone");
    expect(screen.getByText(EXACT_COPY_SAVE_REASON)).toBeTruthy();
    const sent = await submitDraft();
    expect(sent.import_unchanged).toBe(true);
    // (The form's "stone" — which the save stores as no key at all.)
    expect(["", "stone"]).toContain((sent.frame_style as { dungeonTone?: string }).dungeonTone ?? "");
  });

  it("…but a real change of stone on a Stone printing is an edit", async () => {
    renderForm([...M15, ...ALL_TONES]);
    await importPayload(payloadOf(dungeon("tafr", "21"), [...M15, ...ALL_TONES]));
    await pickStone("Moss");
    expect(screen.queryByText(EXACT_COPY_SAVE_REASON)).toBeNull();
    const sent = await submitDraft();
    expect(sent.import_unchanged ?? false).toBe(false);
    expect((sent.frame_style as { dungeonTone?: string }).dungeonTone).toBe("moss");
  });

  it("…and so is Stone on a Slate printing (Dungeon of the Mad Mage)", async () => {
    renderForm([...M15, ...ALL_TONES]);
    await importPayload(payloadOf(dungeon("tafr", "20"), [...M15, ...ALL_TONES]));
    await pickStone("Stone");
    expect(preview().tone).toBe("stone");
    expect(screen.queryByText(EXACT_COPY_SAVE_REASON)).toBeNull();
    const sent = await submitDraft();
    expect(sent.import_unchanged ?? false).toBe(false);
  });
});
