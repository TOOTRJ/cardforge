// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FRAME_TEMPLATE_VALUES, type GameSystem } from "@/types/card";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CLASS_REMINDER } from "@/lib/cards/class-case";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import type { GuestDraft } from "@/lib/creator/guest-draft";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";

// ---------------------------------------------------------------------------
// The subtype follow's key, settled (TODO 4.5e PR 3; #875's checks). A card
// that ARRIVES with its frame — an import, an AI fill that names its frame,
// a restored guest draft — keeps that frame: settleTokenTextFollow writes
// the follow's own key (subtypeDressKeyOf), so the Vehicle / station / Class
// follow never fires again on words the card arrived with. Main wrote the
// key in another shape (`kind|subtypesSay(…, "Vehicle")`) and moved every
// one of these onto the dress its subtypes name — the paths below, each
// held to the frame it came with (CLAUDE.md: "an import, a restored guest
// draft or an AI fill that names its frame brings its own frame").
// ---------------------------------------------------------------------------

const toast = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn(), success: vi.fn(), message: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/create", useSearchParams: () => new URLSearchParams() }));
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
const actions = vi.hoisted(() => ({ createCardAction: vi.fn(), updateCardAction: vi.fn(), linkDeckCardAction: vi.fn(), recordFrameRequestAction: vi.fn() }));
vi.mock("@/lib/cards/actions", () => ({ createCardAction: actions.createCardAction, updateCardAction: actions.updateCardAction }));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: actions.linkDeckCardAction }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: actions.recordFrameRequestAction }));
vi.mock("@/lib/analytics/funnel-client", () => ({ trackFunnelEvent: vi.fn(), postFunnelEvent: vi.fn() }));
vi.mock("@/lib/cards/art-upload-client", () => ({ uploadCardArtFile: vi.fn() }));
vi.mock("@/lib/cards/upload-watermark-server", () => ({ uploadWatermarkServerAction: vi.fn() }));
const hooks = vi.hoisted(() => ({ onImport: null as null | ((payload: unknown) => unknown), fillWant: [] as string[] }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: (props: { onImport: (payload: unknown) => unknown }) => {
    hooks.onImport = props.onImport;
    return null;
  },
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: { want: string[] }) => void }) => (
    <button type="button" data-testid="run-fill" onClick={() => onGenerate({ want: hooks.fillWant })}>
      run fill
    </button>
  ),
}));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { frameStyle?: { template?: string } }) => <div data-testid="card-preview" data-template={props.frameStyle?.template ?? ""} />,
}));
// The guest draft's store, in memory (the storage itself is
// tests/unit/creator/guest-draft.test.ts): `kept.draft` is the stored draft.
const kept = vi.hoisted(() => ({ draft: null as GuestDraft | null, rev: null as string | null, written: 0 }));
vi.mock("@/lib/creator/guest-draft", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/creator/guest-draft")>();
  const stored = () => (kept.draft ? { ...kept.draft, v: real.GUEST_DRAFT_VERSION, savedAt: Date.now() - 1, rev: kept.rev } : null);
  const backend: import("@/lib/creator/guest-draft").GuestDraftBackend = {
    keepsPictures: true,
    get: async () => stored(),
    update: async (decide) => {
      const next = decide(stored());
      if (next === "delete") {
        kept.draft = null;
        kept.rev = null;
      } else if (next) {
        const { rev, ...rest } = next;
        kept.draft = { values: rest.values, pictures: rest.pictures, tags: rest.tags, base: rest.base, claimedBy: rest.claimedBy } as GuestDraft;
        kept.rev = rev ?? null;
        kept.written += 1;
      }
    },
    delete: async () => {
      kept.draft = null;
      kept.rev = null;
    },
  };
  return { ...real, createGuestDraftStore: () => real.createGuestDraftStore({ backends: () => [backend] }) };
});

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const ART = "https://example.supabase.co/storage/v1/object/public/card-art/u/imported.png";
// Every combo verified: every dress the subtypes name is there to move onto.
const ALL = FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));
const LEVELS = `${CLASS_REMINDER}\nWhen this Class enters, draw a card.\n{1}{U}: Level 2\nCreatures you control get +1/+1.\n{3}{U}: Level 3\nScry 2.`;

beforeEach(() => {
  window.history.replaceState({}, "", "/create?step=identity");
  kept.draft = null;
  kept.rev = null;
  kept.written = 0;
  try {
    window.sessionStorage.clear();
  } catch {
    // no storage: nothing to clear
  }
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "44444444-4444-4444-8444-444444444444", slug: "x" });
  actions.linkDeckCardAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
  hooks.onImport = null;
});

const template = () => screen.getAllByTestId("card-preview")[0]!.getAttribute("data-template");
const settle = (ms = 300) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const fixtures = path.join(process.cwd(), "tests/unit/scryfall/fixtures");
function printing(key: string, file: string): ScryfallCard {
  const json = JSON.parse(fs.readFileSync(path.join(fixtures, file), "utf8"));
  return scryfallCardSchema.parse(structuredClone((json.printings ?? json)[key]));
}

describe("an import keeps the frame it came with", () => {
  it("FCA #62 Smuggler's Copter: its landing, m15artifact — never the Vehicle frame its subtype names (main moved it there)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
    const card = printing("fca-62", "source-material-printings.json");
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={ALL} />);
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(ALL)) as { frame_template?: string; subtypes_text?: string };
    expect(patch.frame_template).toBe("m15artifact");
    expect(patch.subtypes_text).toMatch(/Vehicle/);
    await act(async () => {
      await hooks.onImport!({ patch, importedArtUrl: ART, source: { name: card.name, scryfallUri: null } });
    });
    await settle();
    expect(template()).toBe("m15artifact");
  });
});

/** An AI fill whose step answers `fill` (it names its frame). */
function stubFill(fill: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/ai/jobs") return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      if (url.startsWith("/api/ai/jobs/job-1/step")) {
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
}
const FILL_BASE = { art_url: ART, artist_credit: "T", deck_id: null, rarity: "uncommon", supertype: null };

describe("an AI fill that names its frame keeps it", () => {
  for (const [name, fill] of [
    [
      "a Vehicle named on m15artifact (main: the Vehicle frame)",
      { title: "Sky Skiff", cost: "{2}", card_type: "artifact", subtypes: ["Vehicle"], color_identity: ["colorless"], rules_text: "Flying\nCrew 1", power: "3", toughness: "2", frame_template: "m15artifact" },
    ],
    [
      "a Class named on m15 (main: the Class frame)",
      { title: "Scholar's Talent", cost: "{1}{U}", card_type: "enchantment", subtypes: ["Class"], color_identity: ["blue"], rules_text: LEVELS, frame_template: "m15" },
    ],
    [
      "a tierless Spacecraft named on m15artifact (main: the station frame, which prints its P/T on a tier it hasn't got)",
      { title: "Star Skiff", cost: "{2}{U}", card_type: "artifact", subtypes: ["Spacecraft"], color_identity: ["blue"], rules_text: "Flying\nWhenever this Spacecraft attacks, draw a card.", power: "3", toughness: "3", frame_template: "m15artifact" },
    ],
    [
      "a Planet named on m15land (main: the station land frame)",
      { title: "Verdant World", cost: "", card_type: "land", subtypes: ["Planet"], color_identity: ["green"], rules_text: "{T}: Add {G}.", frame_template: "m15land" },
    ],
  ] as const) {
    it(name, async () => {
      hooks.fillWant = ["title", "cost", "type_line", "rules_text", "stats"];
      stubFill({ ...FILL_BASE, ...fill });
      render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={ALL} />);
      await act(async () => {
        fireEvent.click(screen.getByTestId("run-fill"));
      });
      await waitFor(() => expect(toast.success).toHaveBeenCalled(), { timeout: 15_000 });
      await settle();
      expect(template()).toBe(fill.frame_template);
    });
  }
});

describe("a restored guest draft keeps its frame", () => {
  const title = () => screen.getByLabelText("Title", { exact: false, selector: "input" }) as HTMLInputElement;
  /** A guest's draft, written by the guest creator, then given `values`. */
  async function guestDraftWith(values: Record<string, unknown>) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
    render(<CardCreatorForm mode="create" userId={null} gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={ALL} guestDraft="guest" />);
    await act(async () => {
      fireEvent.change(title(), { target: { value: "Kept Card" } });
    });
    await waitFor(() => expect((kept.draft?.values as { title?: string } | undefined)?.title).toBe("Kept Card"), { timeout: 3000 });
    cleanup();
    const draft = kept.draft!;
    kept.draft = {
      ...draft,
      values: { ...draft.values, ...values, frame_style: { ...(draft.values.frame_style as object), ...(values.frame_style as object) } },
    } as GuestDraft;
  }
  for (const [name, values] of [
    [
      "a Vehicle on m15artifact (main: the Vehicle frame)",
      { card_type: "artifact", subtypes_text: "Vehicle", color_identity: ["colorless"], power: "3", toughness: "3", frame_style: { template: "m15artifact" } },
    ],
    ["a blue Class on m15 (main: the Class frame)", { card_type: "enchantment", subtypes_text: "Class", color_identity: ["blue"], frame_style: { template: "m15" } }],
    ["a Planet on m15land (main: the station land frame)", { card_type: "land", subtypes_text: "Planet", color_identity: ["green"], frame_style: { template: "m15land" } }],
  ] as const) {
    it(name, async () => {
      await guestDraftWith(values);
      render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={ALL} guestDraft="restore" />);
      await waitFor(() => expect(title().value).toBe("Kept Card"), { timeout: 5000 });
      await settle(500);
      expect(template()).toBe(values.frame_style.template);
    });
  }
});
