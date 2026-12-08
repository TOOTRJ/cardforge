// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FRAME_TEMPLATE_VALUES, type GameSystem } from "@/types/card";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import archCrownPrintings from "../scryfall/fixtures/arch-token-crown-printings.json";
import legendaryWordPrintings from "../scryfall/fixtures/token-legendary-word.json";
import importPrintings from "../scryfall/fixtures/import-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.53b's independent check: a token the printing makes legendary
// WITHOUT printing the word — TCM2 #15 Tuktuk the Returned on the 2014–19
// arch, T2XM #28 on the full-art design ("Token Artifact Creature — Goblin
// Golem"; its crown says legendary) — imports with "Legendary" in its
// `supertype` and its line as printed in `printed_types` (owner Round 69,
// lib/scryfall/import-mapper.ts legendaryTokenSupertype). Through the REAL
// form the Types-field sync (components/creator/types-field.tsx) re-read the
// supertype from that line when the import turned the form's card type from
// creature to token, and the card saved "Artifact Creature": crownless, and
// still `import_unchanged: true`. main's bug on the full-art design too. An
// import's own type line now stands (useTypesFieldSync's `held`), through
// the deck pre-fill and the import dialog alike; a legendary token that
// prints the word (TDOM #10) and a non-legendary one are as before.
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
  CardPreview: () => <div data-testid="card-preview" />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const ART = "https://example.supabase.co/storage/v1/object/public/card-art/u/imported.png";
const EVERYTHING = FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));

const PRINTINGS = { ...(archCrownPrintings as Record<string, unknown>), ...(legendaryWordPrintings as Record<string, unknown>) };
const printing = (key: string): ScryfallCard => scryfallCardSchema.parse(structuredClone(PRINTINGS[key]));
const patchOf = (card: ScryfallCard) => JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(EVERYTHING))));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  importer.payload = null;
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

function stubServer(card: ScryfallCard) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/scryfall/named")) {
        return new Response(JSON.stringify({ ok: true, card: { name: card.name, scryfall_uri: null }, patch: patchOf(card) }), { status: 200 });
      }
      if (url.startsWith("/api/scryfall/import-art")) {
        return new Response(JSON.stringify({ ok: true, publicUrl: ART }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "44444444-4444-4444-8444-444444444444", slug: "imported" });
  actions.linkDeckCardAction.mockResolvedValue({ ok: true });
}

/** The deck pre-fill (/create?deckCard=): the real handler, its art. */
async function prefill(card: ScryfallCard) {
  stubServer(card);
  render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={EVERYTHING}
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
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The import dialog, over a fresh form (a creature by default). */
async function viaDialog(card: ScryfallCard) {
  stubServer(card);
  render(
    <CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={EVERYTHING} />,
  );
  importer.payload = { patch: patchOf(card), importedArtUrl: ART, source: { name: card.name, scryfallUri: null } };
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "test: import" }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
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
  return actions.createCardAction.mock.calls[0][0] as Record<string, unknown> & { frame_style: Record<string, unknown> };
}

const LOST_WORD: [string, string][] = [
  ["tcm2-15", "m15tokenartifacttext"],
  ["t2xm-28", "m20tokenartifacttext"],
];

describe.each([
  ["the deck pre-fill", prefill],
  ["the import dialog", viaDialog],
] as const)("a token whose crown makes it legendary keeps the word — %s", (_path, land) => {
  it.each(LOST_WORD)("%s: saves Legendary in its supertype, its line as printed, the crown on, untouched", { timeout: 60_000 }, async (key, template) => {
    const card = printing(key);
    expect(mapScryfallToFormPatch(card)).toMatchObject({ supertype: "Legendary Artifact Creature", printed_types: "Artifact Creature" });
    await land(card);
    const payload = await saveAsDraft();
    expect(payload.card_type).toBe("token");
    expect(payload.supertype).toBe("Legendary Artifact Creature");
    expect(payload.printed_types).toBe("Artifact Creature");
    expect(payload.frame_style).toMatchObject({ template, crown: true });
    expect(payload.import_unchanged).toBe(true);
  });

  it("a legendary token that prints the word (TDOM #10) saves as before", { timeout: 60_000 }, async () => {
    await land(printing("tdom-10"));
    const payload = await saveAsDraft();
    expect(payload).toMatchObject({ card_type: "token", supertype: "Legendary Creature", import_unchanged: true });
    expect(payload.printed_types ?? null).toBeNull();
    expect(payload.frame_style).toMatchObject({ template: "m15tokentext", crown: true });
  });
});

// ---------------------------------------------------------------------------
// …and after the import (the 4.53b re-check): the word the printed line
// leaves out on purpose — Tuktuk's "Legendary" — stays out of the line and
// keeps its place in the supertype through every later sync: a token type
// word on or off moves only its own word in the line; the Legendary chip
// off and on moves only the supertype; a Types-field edit or a card-type
// change keeps the word the card had. And the import's hold is ONE state,
// once: after a second import of the same card (no value changes, so the
// hold is never taken there), the next type-word change syncs the line.
// ---------------------------------------------------------------------------

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
/** Finds an element on whichever step shows it (walking the step rail). */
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
/** A chip of a named group (a radiogroup or a group of toggles). */
async function chip(group: string, label: RegExp) {
  const el = await reach(() => {
    const g = Array.from(document.querySelectorAll("[role='radiogroup'],[role='group']")).find((x) => x.getAttribute("aria-label") === group);
    return (Array.from(g?.querySelectorAll("[role='radio'],button") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined) ?? null;
  }, `${group} ${label}`);
  await click(el);
}
/** Types typed into the front's Types field, and the field left. */
async function typeTypes(value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>("[data-testid='types-field-input-front']"), "the Types field");
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
}
const words = (text: unknown) => String(text ?? "").split(/\s+/).filter(Boolean).sort();

describe("Tuktuk after the import: the word its line leaves out stays out of the line and on the card", () => {
  const tuktuk = () => printing("tcm2-15");

  it("S07 — a Types-field edit keeps Legendary on the card (and out of the typed line)", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    await typeTypes("Creature Artifact");
    const payload = await saveAsDraft();
    expect(words(payload.supertype)).toEqual(words("Legendary Creature Artifact"));
    expect(payload.printed_types).toBe("Creature Artifact");
    expect(payload.frame_style).toMatchObject({ crown: true });
  });

  it("S09 — a token type word on puts that word in the line, never Legendary", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    await chip("Token types", /^Enchantment/);
    const payload = await saveAsDraft();
    expect(words(payload.supertype)).toEqual(words("Legendary Enchantment Artifact Creature"));
    expect(payload.printed_types).toBe("Enchantment Artifact Creature");
  });

  it("S10 — the same word on then off is the import again", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    await chip("Token types", /^Enchantment/);
    await chip("Token types", /^Enchantment/);
    const payload = await saveAsDraft();
    expect(payload.supertype).toBe("Legendary Artifact Creature");
    expect(payload.printed_types).toBe("Artifact Creature");
    expect(payload.import_unchanged).toBe(true);
  });

  it("S12 — the Legendary chip off then on moves only the supertype: the import again", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    await chip("Token supertypes", /^Legendary/);
    await chip("Token supertypes", /^Legendary/);
    const payload = await saveAsDraft();
    expect(payload.supertype).toBe("Legendary Artifact Creature");
    expect(payload.printed_types).toBe("Artifact Creature");
    expect(payload.import_unchanged).toBe(true);
  });

  it("S11 — the Legendary chip off takes the word off the card alone", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    await chip("Token supertypes", /^Legendary/);
    const payload = await saveAsDraft();
    expect(payload.supertype).toBe("Artifact Creature");
    expect(payload.printed_types).toBe("Artifact Creature");
  });

  it("S13 — a card-type change keeps the word the card had", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    await chip("Card type", /^Creature/);
    const payload = await saveAsDraft();
    expect(payload.card_type).toBe("creature");
    expect(words(payload.supertype)).toEqual(words("Legendary Artifact"));
    expect(payload.printed_types).toBe("Artifact Creature");
  });

  it("the deck pre-fill the same (S27: a token type word on)", { timeout: 60_000 }, async () => {
    await prefill(tuktuk());
    await chip("Token types", /^Enchantment/);
    const payload = await saveAsDraft();
    expect(words(payload.supertype)).toEqual(words("Legendary Enchantment Artifact Creature"));
    expect(payload.printed_types).toBe("Enchantment Artifact Creature");
  });

  it("the hold is one state, once: a re-import, then a type word on, syncs the line (S19)", { timeout: 60_000 }, async () => {
    await viaDialog(tuktuk());
    importer.payload = { patch: patchOf(tuktuk()), importedArtUrl: ART, source: { name: tuktuk().name, scryfallUri: null } };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "test: import" }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await chip("Token types", /^Enchantment/);
    const payload = await saveAsDraft();
    expect(words(payload.supertype)).toEqual(words("Legendary Enchantment Artifact Creature"));
    expect(payload.printed_types).toBe("Enchantment Artifact Creature");
  });

  it("a card whose line leaves nothing out syncs exactly as before (DOM #168: Types typed, then the Nyx frame)", { timeout: 60_000 }, async () => {
    const elves = scryfallCardSchema.parse(structuredClone((importPrintings as Record<string, unknown>)["dom-168"]));
    await viaDialog(elves);
    await typeTypes("Legendary Creature");
    await chip("Frame variations", /^Nyx/);
    const payload = await saveAsDraft();
    expect(payload.supertype).toBe("Legendary Enchantment");
    expect(payload.printed_types).toBe("Legendary Enchantment Creature");
  });
});
