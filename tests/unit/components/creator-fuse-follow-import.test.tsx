// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FRAME_TEMPLATE_VALUES, type GameSystem } from "@/types/card";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import fusePrintings from "../scryfall/fixtures/fuse-printings.json";
import importPrintings from "../scryfall/fixtures/import-printings.json";

// ---------------------------------------------------------------------------
// The fuse dress's follow (TODO 4.7's fuse, owner Q1 of #873) never moves an
// IMPORT: a printing lands where the import lands it (finalizeImportMatch —
// the dress once BOTH halves' colours are verified there, else main's
// landing) and an untouched one saves `import_unchanged: true` on that
// frame, whatever the dress's ticks. Through the deck pre-fill — the real
// import handler, its art, its settle window — as
// creator-import-unchanged-printings.test.tsx walks every other printing.
// After the import the follow starts from the import's frame: the maker's
// own edit that leaves the Fuse lines alone moves nothing, and taking every
// Fuse line off a printing on the dress is the maker's way back to split.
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
// The import dialog needs Scryfall: a stand-in with ONE button that hands the
// form the payload the test set, through the same `onImport`.
const importer = vi.hoisted(() => ({ payload: null as unknown }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: ({ onImport }: { onImport: (payload: unknown) => unknown }) => (
    <button type="button" data-testid="import-apply" onClick={() => onImport(importer.payload)}>
      import
    </button>
  ),
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="card-preview" /> }));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const ART = "https://example.supabase.co/storage/v1/object/public/card-art/u/imported.png";

/** Everything published but the fuse dress: every printing lands where
 *  main lands it. */
const NO_DRESS = FRAME_TEMPLATE_VALUES.filter((t) => t !== "fuse").flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));
/** …and the dress in red alone (owner's first tick): a red // white
 *  printing still lands short of it, white missing. */
const DRESS_RED = [...NO_DRESS, frameComboKey("fuse", "r")];
/** Everything published. */
const EVERYTHING = FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));

const FUSE = (fusePrintings as unknown as { printings: Record<string, unknown> }).printings;
const OTHER = importPrintings as unknown as Record<string, unknown>;
const printing = (key: string): ScryfallCard => scryfallCardSchema.parse(structuredClone(FUSE[key] ?? OTHER[key]));
/** Where the import lands a printing on a database (the route's answer:
 *  the finalized match's frame — `landOn ?? template`, as the creator reads
 *  it — else the patch's own). */
const landingOf = (card: ScryfallCard, verified: readonly string[]) => {
  const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(verified));
  return patch.frame_match ? (patch.frame_match.landOn ?? patch.frame_match.template) : patch.frame_template;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

/** The import dialog's way in: a new card, the printing imported over it
 *  (the form stays dirty — no reset follows, as the deck pre-fill's does). */
async function importInDialog(
  card: ScryfallCard,
  verified: readonly string[],
  /** An admin's frame preview: the published set (the import route's). */
  preview?: { published: readonly string[] },
) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "44444444-4444-4444-8444-444444444444", slug: "imported" });
  render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={[...verified]}
      {...(preview ? { framePreview: { param: "fuse", publishedKeys: [...preview.published], walkthrough: null } as never } : {})}
    />,
  );
  // The maker typed something first: the form is dirty before the import.
  await goTo("Identity");
  await act(async () => {
    fireEvent.change(document.querySelector("[name='title']")!, { target: { value: "Something" } });
  });
  // (The import route finalizes against the published set.)
  const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(preview?.published ?? verified));
  importer.payload = { patch: JSON.parse(JSON.stringify(patch)), importedArtUrl: ART, source: { name: card.name, scryfallUri: null } };
  await act(async () => {
    fireEvent.click(screen.getByTestId("import-apply"));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function prefill(card: ScryfallCard, verified: readonly string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/scryfall/named")) {
        return new Response(
          JSON.stringify({
            ok: true,
            card: { name: card.name, scryfall_uri: null },
            patch: JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(verified)))),
          }),
          { status: 200 },
        );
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

async function landed() {
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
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
  return actions.createCardAction.mock.calls[0][0] as { frame_style?: { template?: string }; import_unchanged?: boolean; rules_text?: string };
}

async function goTo(step: string) {
  const button = screen.queryAllByTitle(`Go to ${step}`)[0];
  if (button) {
    await act(async () => {
      fireEvent.click(button);
    });
  }
}

async function typeRules(name: "rules_text" | "back_face.rules_text", value: string) {
  await goTo("Text & stats");
  const tab = screen.getByRole("tab", { name: new RegExp(`^${name === "rules_text" ? "Left half" : "Right half"}`) });
  await act(async () => {
    fireEvent.click(tab);
  });
  const box = document.querySelector<HTMLElement>(`[data-field='${name}']`)!;
  // Typed, then left: two events, as in a browser (the follow waits for
  // the text to settle and runs when the box loses focus).
  await act(async () => {
    box.textContent = value;
    fireEvent.input(box);
  });
  await act(async () => {
    fireEvent.blur(box);
  });
}

// The 2015 printings (exact on the dress), a gold // gold 2003 one (nearest
// on it with `fuse/m`), a two-colour 2003 one, a Universes Beyond one, a
// playtest card (main's landing whatever is ticked), a Magic Online render,
// the oval-stamped TMC #35 — and Fire // Ice, a split card with no Fuse line.
const KEYS = ["cmr-456", "gk1-45", "dmc-174", "dgm-123", "dgm-135", "who-131", "unk-20250218", "pio-398", "tmc-35", "dmr-215"];

describe.each([
  ["the dress unticked", NO_DRESS],
  ["the dress in red alone", DRESS_RED],
  ["everything ticked", EVERYTHING],
] as const)("an import lands where the import lands it and saves untouched — %s", (_db, verified) => {
  it.each(KEYS)("%s", { timeout: 30_000 }, async (key) => {
    const card = printing(key);
    prefill(card, verified);
    await landed();
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe(landingOf(card, verified));
    expect(payload.import_unchanged).toBe(true);
  });
});

describe.each([
  ["the dress unticked", NO_DRESS],
  ["the dress in red alone", DRESS_RED],
  ["everything ticked", EVERYTHING],
] as const)("the import dialog's import lands where the import lands it — %s", (_db, verified) => {
  it.each(KEYS)("%s", { timeout: 30_000 }, async (key) => {
    const card = printing(key);
    await importInDialog(card, verified);
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe(landingOf(card, verified));
    expect(payload.import_unchanged).toBe(true);
  });
});

describe("the landings the cases above stand on (the test bites both ways)", () => {
  it("Wear // Tear CMR #456: split short of white, the dress with both halves' colours", () => {
    expect(landingOf(printing("cmr-456"), NO_DRESS)).toBe("split");
    expect(landingOf(printing("cmr-456"), DRESS_RED)).toBe("split");
    expect(landingOf(printing("cmr-456"), EVERYTHING)).toBe("fuse");
    // A playtest card keeps main's landing — Fast // Furious, red // red, on
    // split, where the follow WOULD move a card the maker typed (the dress
    // verified in red): only the import's settling keeps it there.
    expect(landingOf(printing("unk-20250218"), DRESS_RED)).toBe("split");
    expect(landingOf(printing("unk-20250218"), EVERYTHING)).toBe("split");
    // Fire // Ice is never fuse's.
    expect(landingOf(printing("dmr-215"), EVERYTHING)).toBe("split");
  });
});

describe("after the import, the follow starts from the import's frame", () => {
  it("an edit that leaves the Fuse lines alone moves nothing (CMR #456 on split, the dress in red alone)", { timeout: 30_000 }, async () => {
    const card = printing("cmr-456");
    prefill(card, DRESS_RED);
    await landed();
    await goTo("Identity");
    await act(async () => {
      fireEvent.change(document.querySelector("[name='title']")!, { target: { value: "Wear Down" } });
    });
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.import_unchanged).toBe(false);
  });

  it("…and on the dress, the maker taking every Fuse line off goes back to split (everything ticked)", { timeout: 30_000 }, async () => {
    const card = printing("cmr-456");
    prefill(card, EVERYTHING);
    await landed();
    await typeRules("rules_text", "Destroy target artifact.");
    await typeRules("back_face.rules_text", "Destroy target enchantment.");
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.import_unchanged).toBe(false);
  });
});

// The re-check of #877 (N1, L1).
const withoutFuseLines = (text: string | null | undefined) =>
  (text ?? "")
    .split("\n")
    .filter((line) => !/^\s*fuse\b/i.test(line))
    .join("\n");
/** The second part's Identity tab. */
async function rightHalfIdentity() {
  await goTo("Identity");
  await act(async () => {
    fireEvent.click(screen.getByRole("tab", { name: /^Right half/ }));
  });
}

describe("N1: a frame the import settled stands — an edit undone never moves it", () => {
  // Fast // Furious (a playtest card: the import lands it on split whatever
  // is ticked), red // red — the follow would put it on the dress in red.
  it.each([
    ["the dress in red alone", DRESS_RED],
    ["everything ticked", EVERYTHING],
  ] as const)("the part-colour switch off and on again: still split, still untouched — %s", { timeout: 60_000 }, async (_db, verified) => {
    const card = printing("unk-20250218");
    expect(landingOf(card, verified)).toBe("split");
    await importInDialog(card, verified);
    for (let i = 0; i < 2; i += 1) {
      await rightHalfIdentity();
      await act(async () => {
        fireEvent.click(screen.getByRole("switch", { name: /each part in its own colour/i }));
      });
    }
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.import_unchanged).toBe(true);
  });

  it("the part-colour switch off alone (the follow's answer unchanged): still split", { timeout: 60_000 }, async () => {
    await importInDialog(printing("unk-20250218"), EVERYTHING);
    await rightHalfIdentity();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: /each part in its own colour/i }));
    });
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
  });
});

describe("L1 (the re-check): an admin's frame preview gates a save that is no preview on the published set, in the first part's own colour", () => {
  // Everything published but the dress in blue, which the admin previews.
  const PUBLISHED = EVERYTHING.filter((key) => key !== "fuse/u");

  it.each(["dgm-134", "dgm-129"])("%s: the Fuse lines off, then the left one typed again — still split (a round trip)", { timeout: 60_000 }, async (key) => {
    const card = printing(key);
    await importInDialog(card, EVERYTHING, { published: PUBLISHED });
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(PUBLISHED)) as unknown as { rules_text?: string; back_face?: { rules_text?: string } };
    await typeRules("rules_text", withoutFuseLines(patch.rules_text));
    await typeRules("back_face.rules_text", withoutFuseLines(patch.back_face?.rules_text));
    await typeRules("rules_text", patch.rules_text ?? "");
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
  });

  it("dgm-134 Turn // Burn, its second colour changed on the way (no round trip): the dress refused in blue — still split", { timeout: 60_000 }, async () => {
    const card = printing("dgm-134");
    await importInDialog(card, EVERYTHING, { published: PUBLISHED });
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(PUBLISHED)) as unknown as { rules_text?: string; back_face?: { rules_text?: string } };
    await typeRules("rules_text", withoutFuseLines(patch.rules_text));
    await typeRules("back_face.rules_text", withoutFuseLines(patch.back_face?.rules_text));
    // Burn's colour row: red off, white on.
    await rightHalfIdentity();
    const row = screen.getByRole("group", { name: "Second part's colour" });
    await act(async () => {
      fireEvent.click(within(row).getByRole("button", { name: /^red/i }));
    });
    await act(async () => {
      fireEvent.click(within(row).getByRole("button", { name: /^white/i }));
    });
    await typeRules("rules_text", patch.rules_text ?? "");
    const payload = (await saveAsDraft()) as { frame_style?: { template?: string; firstPartColor?: string[] }; back_face?: { color_identity?: string[] } };
    expect(payload.back_face?.color_identity).toEqual(["white"]);
    expect(payload.frame_style?.firstPartColor).toEqual(["blue"]);
    expect(payload.frame_style?.template).toBe("split");
  });
});
