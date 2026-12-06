// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import printings from "../cards/fixtures/reference-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch, resolveImportFrame } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { scryfallCardSchema } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// The creator's import lands only in the card's OWN colour (the #872 check,
// owner 2026-12-05): with no frame of the kind published in that colour, the
// resolver's last resort is a candidate frame in ANOTHER colour, reported as
// "frame-switched" with that colour's key. The import chooser and the remix
// (`remixFrameFor`) already refuse it; the creator's import handler took it —
// a colourless artifact with only a showcase ticked in `c` (no showcase is a
// stand-in) landed on the Artifact frame verified in WHITE alone, a frame the
// save's gate refuses. It keeps the current frame and says why instead.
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
const actions = vi.hoisted(() => ({ createCardAction: vi.fn(), updateCardAction: vi.fn(), recordFrameRequestAction: vi.fn() }));
vi.mock("@/lib/cards/actions", () => ({ createCardAction: actions.createCardAction, updateCardAction: actions.updateCardAction }));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn() }));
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
  CardPreview: (props: { frameStyle?: { template?: string } }) => <div data-testid="card-preview" data-template={props.frameStyle?.template ?? ""} />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
/** FIC #228 Herald's Horn: a colourless Artifact on the extended-art frame. */
const HERALDS_HORN = "48a8abd6-8b5f-45b6-9f82-f2ce17d86222";
/** The plain frames in WHITE alone; in colourless, a showcase alone. */
const VERIFIED = [...["m15", "m15artifact", "m15land"].map((t) => frameComboKey(t as never, "w")), frameComboKey("mh2sketchartifact", "c")];

const template = () => screen.getAllByTestId("card-preview")[0]!.dataset.template;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
  importer.payload = null;
});

describe("an import whose frames are published only in another colour", () => {
  it("is the resolver's other-colour last resort (the case this guards)", () => {
    const card = scryfallCardSchema.parse((printings as Record<string, unknown>)[HERALDS_HORN]);
    const verified = new Set(VERIFIED);
    const { resolution } = resolveImportFrame({
      patch: finalizeImportMatch(mapScryfallToFormPatch(card), verified),
      kind: "artifact",
      current: { template: "m15", cardType: "artifact", colors: ["colorless"] },
      verifiedKeys: verified,
    });
    expect(resolution).toEqual({ status: "frame-switched", template: "m15artifact", colorKey: "w", fromTemplate: "extendedart" });
  });

  it("keeps the current frame and says why — never takes the Artifact frame verified in white alone as its landing", async () => {
    const card = scryfallCardSchema.parse((printings as Record<string, unknown>)[HERALDS_HORN]);
    const patch = JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(VERIFIED))));
    importer.payload = { patch, importedArtUrl: null, source: { name: card.name, scryfallUri: null } };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "test: import" }));
    });
    // The import's own landing: refused, said — never "using Artifact" as
    // if the card could be saved there in colourless.
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("M15 (2015) Extended Art isn't available in colorless yet — kept the current frame."));
    expect(toast.info).not.toHaveBeenCalledWith(expect.stringMatching(/— using /));
    // (The frame it keeps is the one the KIND change landed on before it —
    // the Artifact frame, the kind change's own colour switch, which the
    // import's colourless then overrides: main's flow for any import whose
    // kind has no frame in its colour, untouched here.)
    expect(template()).toBe("m15artifact");
  });
});
