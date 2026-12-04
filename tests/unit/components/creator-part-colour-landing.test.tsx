// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FrameStyle, GameSystem } from "@/types/card";
import rooms from "../scryfall/fixtures/room-printings.json";
import parts from "../scryfall/fixtures/part-colour-printings.json";

// ---------------------------------------------------------------------------
// A two-part card in each part's colour lands on its frame in the CREATOR
// where both parts' colours are verified there — although the frame's gold
// master (`m`, no part's) is not (TODO 4.26 / 4.27). The import finalized it
// on the frame (finalizeImportMatch: verified per part), and the creator's
// own resolve (resolveImportFrame → importFrameColorKey) asked for the card's
// WHOLE colour: `room/m`, `split/m` unticked, it fell through to the M15
// standard — a gold W+U enchantment with a legacy back, and a toast saying
// the Room frame isn't available in gold. The resolve now asks for the FIRST
// part's colour wherever the look stays on (the save's gate,
// frameGateColors), and never stands an EXCLUSIVE kind (the Room) in on a
// frame it refuses. Through the REAL creator form, the stub import dialog
// handing it the real mapper's finalized patch:
//   • every two-colour Room printing (9) with production's ticks plus the
//     planned `room` w u b r g (m unticked): the Room frame, each door in
//     its own colour, the card both doors' colour, no toast;
//   • Fire // Ice with split ticked w u b r g (m not): the split frame,
//     each half in its own colour;
//   • before the Room ticks, DSK #227 is main's import: the white
//     enchantment on M15 (room-fallback-main.test.ts holds every field).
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
  CardPreview: (props: { frameStyle?: unknown; colorIdentity?: string[]; backFace?: { color_identity?: string[] } | null }) => (
    <div
      data-testid="card-preview"
      data-frame-style={JSON.stringify(props.frameStyle ?? null)}
      data-colors={(props.colorIdentity ?? []).join(",")}
      data-back-colors={(props.backFace?.color_identity ?? []).join(",")}
    />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const FIVE = ["w", "u", "b", "r", "g"];

/** Production's verified combos (supabase/seed.sql's frame_reviews block). */
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  return out;
}
const PROD = productionKeys();
/** The planned ticks: production's and the Room in its five colours. */
const PLANNED = new Set([...PROD, ...FIVE.map((k) => `room/${k}`)]);
/** …and split in its five colours, gold not. */
const SPLIT_TICKED = new Set([...PROD, ...FIVE.map((k) => `split/${k}`)]);

const ROOMS = (rooms as { printings: Record<string, ScryfallCard> }).printings;
const PARTS = (parts as { printings: Record<string, ScryfallCard> }).printings;

const preview = () => screen.getAllByTestId("card-preview")[0]!.dataset;
const style = () => JSON.parse(preview().frameStyle ?? "null") as FrameStyle;

function renderForm(verified: ReadonlySet<string>) {
  render(
    <CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={[...verified]} />,
  );
}
async function importCard(card: ScryfallCard, verified: ReadonlySet<string>) {
  const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  importer.payload = { patch, importedArtUrl: null, source: { name: card.name, scryfallUri: null } };
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "test: import" }));
  });
}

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

const TWO_COLOUR_ROOMS = Object.entries(ROOMS).filter(([, card]) => (card.colors ?? []).length === 2);

describe("a two-colour Room in the creator, with the planned ticks (room w u b r g, gold not)", () => {
  it("covers the nine printings", () => {
    expect(TWO_COLOUR_ROOMS.map(([key]) => key).sort()).toEqual(
      ["dsk-227", "dsk-230", "dsk-235", "dsk-342", "dsk-343", "pdsk-227p", "pdsk-227s", "pdsk-230p", "pdsk-230s"],
    );
  });

  it.each(TWO_COLOUR_ROOMS)("%s lands on the Room frame, each door in its own colour", async (_key, card) => {
    renderForm(PLANNED);
    await importCard(card, PLANNED);
    const first = card.name.startsWith("Restricted Office") ? "white" : "red";
    expect(style()).toMatchObject({ template: "room", firstPartColor: [first] });
    expect(style().partColor).not.toBe(false);
    expect(preview().backColors).toBe("blue");
    // The card is both doors' colour (M2): gold, as the import stores it.
    expect(preview().colors).toBe("multicolor");
    // …and no "isn't available in gold" toast.
    for (const call of [...toast.info.mock.calls, ...toast.message.mock.calls, ...toast.error.mock.calls]) {
      expect(String(call[0])).not.toMatch(/isn't available/);
    }
  });

  it("before the Room's ticks, DSK #227 is main's import: the white enchantment on M15", async () => {
    renderForm(PROD);
    await importCard(ROOMS["dsk-227"]!, PROD);
    expect(style().template).toBe("m15");
    expect(preview().colors).toBe("white");
  });
});

describe("a two-colour split card in the creator, split ticked in its five colours (gold not)", () => {
  it("Fire // Ice lands on the split frame, each half in its own colour", async () => {
    renderForm(SPLIT_TICKED);
    await importCard(PARTS["dmr-215"]!, SPLIT_TICKED);
    expect(style()).toMatchObject({ template: "split", firstPartColor: ["red"] });
    expect(preview().backColors).toBe("blue");
  });
});
