// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { resolveDfcBackFace } from "@/lib/cards/dfc-gate";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { scryfallCardSchema } from "@/lib/scryfall/client";

// ---------------------------------------------------------------------------
// TODO 5.8 through the REAL creator form: an IMPORT of a compass printing
// writes the land type and its land's colour together (XLN #74, Search for
// Azcanta: the blue parchment where `u` is ticked). Its icons switched to
// Arrows, the back goes onto the plain land back — published on `c` alone —
// so it must go COLOURLESS, never keep the blue the import wrote (the
// re-check of #865: the follow's starting colour was the one already on the
// back, so Arrows left blue there and the save was refused). The import
// dialog is a stub that hands the form the real mapper's finalized patch.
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
  CardPreview: (props: { frameStyle?: { dfcIcon?: string }; backFace?: unknown }) => (
    <div data-testid="card-preview" data-family={props.frameStyle?.dfcIcon ?? ""} data-back-face={JSON.stringify(props.backFace ?? null)} />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m"];
const BASE = ["m15", "m15land", "m15artifact"].flatMap((t) => EVERY_COLOUR.map((k) => frameComboKey(t, k)));
/** Production-like: the transform front in blue, the plain land back on
 *  `c` alone — and the parchment ticked in blue. */
const VERIFIED = [
  ...BASE,
  frameComboKey("m15dfcfront", "u"),
  frameComboKey("m15dfcback", "u"),
  frameComboKey("m15dfclandback", "c"),
  frameComboKey("ixalanlandback", "u"),
];

const printings = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "tests/unit/scryfall/fixtures/ixalan-land-back-printings.json"), "utf8"),
) as Record<string, unknown>;

function preview() {
  const el = screen.getAllByTestId("card-preview")[0]!;
  const back = JSON.parse(el.dataset.backFace ?? "null") as { frame_style?: { template?: string }; color_identity?: string[] } | null;
  return { family: el.dataset.family, back: [back?.frame_style?.template ?? null, back?.color_identity ?? null] };
}
const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
function chipIn(group: string, label: RegExp) {
  const radiogroup = screen.getByRole("radiogroup", { name: group });
  const chip = Array.from(radiogroup.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? "")) as HTMLButtonElement | undefined;
  if (!chip) throw new Error(`no ${group} chip ${label}`);
  return chip;
}
async function goTo(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  if (button) await click(button);
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "card-1", slug: "made" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
  importer.payload = null;
});

describe("an imported compass printing, its icons switched to Arrows (TODO 5.8)", () => {
  it("XLN #74 lands on the blue parchment; Arrows puts it on the plain land back, COLOURLESS — and it saves", async () => {
    const card = scryfallCardSchema.parse(printings["xln-74"]);
    const patch = JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(VERIFIED))));
    importer.payload = { patch, importedArtUrl: null, source: { name: card.name, scryfallUri: null } };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED} />);
    await click(screen.getByRole("button", { name: "test: import" }));
    await waitFor(() => expect(preview()).toEqual({ family: "compass", back: ["ixalanlandback", ["blue"]] }));
    await goTo(/^card$/i);
    await click(chipIn("Transform icon family", /^Arrows/));
    await waitFor(() => expect(preview()).toEqual({ family: "arrows", back: ["m15dfclandback", ["colorless"]] }));
    // The save: a draft (the import brought no pictures), the plain land
    // back, colourless — and the server's gate takes it on this list.
    await goTo(/^publish$/i);
    await click(screen.getByTestId("save-as-draft"));
    const save = screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    await click(save);
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.createCardAction.mock.calls[0]![0] as {
      frame_style: { template: string; dfcIcon?: string };
      back_face: { frame_style?: unknown; color_identity?: unknown };
      color_identity: never;
    };
    expect([payload.frame_style.dfcIcon, payload.back_face.frame_style, payload.back_face.color_identity]).toEqual([
      "arrows",
      { template: "m15dfclandback" },
      ["colorless"],
    ]);
    const gate = resolveDfcBackFace({
      frontTemplate: payload.frame_style.template,
      back: payload.back_face as never,
      family: payload.frame_style.dfcIcon,
      frontColorIdentity: payload.color_identity,
      verifiedKeys: new Set(VERIFIED),
    });
    expect(gate.ok ? "saves" : gate.message).toBe("saves");
  });
});
