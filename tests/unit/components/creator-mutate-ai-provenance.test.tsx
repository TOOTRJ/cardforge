// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate (#862's check, round 2): AI provenance of a rules-text
// fill on the mutate frame. The SERVER keeps the card's Mutate line and
// writes the fill as the box under it (`locked.mutate_text`, lib/ai/
// card-fill.ts) and records THAT as the fill's receipt; the creator puts it
// in the field (print typography on the box alone) and the save claims
// `rules_text`, which the receipt check keeps (verifiedAiClaims' comparison,
// aiFieldValue). Through the REAL CardCreatorForm, whose fill request is
// answered by the REAL designCardFill on the `locked` it sent — the model
// alone is a stub (no generation is run).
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
const actions = vi.hoisted(() => ({ createCardAction: vi.fn(), updateCardAction: vi.fn() }));
vi.mock("@/lib/cards/actions", () => actions);
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn(async () => ({ ok: true, deckCardId: "e" })) }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({ ScryfallImportDialog: () => null, toastImportNotice: () => {} }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: Record<string, unknown>) => void }) => (
    <button type="button" data-testid="run-fill" onClick={() => onGenerate({ want: ["rules_text"] })}>
      run fill
    </button>
  ),
}));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="card-preview" /> }));
// The model: one designed card, then the judge (best-effort: it throws).
const model = vi.hoisted(() => ({ answers: [] as (unknown[] | null)[] }));
vi.mock("ai", () => ({
  generateObject: async () => {
    const cards = model.answers.shift();
    if (!cards) throw new Error("model unavailable");
    return { object: { cards } };
  },
}));
vi.mock("@/lib/ai/provider", () => ({ designModel: () => "test/design", judgeModel: () => "test/judge" }));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { designCardFill } from "@/lib/ai/card-fill";
import { aiFieldValue } from "@/lib/cards/ai-provenance";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["w", "u", "b", "r", "g", "c", "m"].flatMap((k) => [frameComboKey("m15", k), frameComboKey("m15mutate" as never, k)]);
const ART = `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png`;
// The maker's own reminder, a straight apostrophe in it: theirs, as typed.
const OWN_LINE = "Mutate {1}{G}{G} (Bob's own words.)";
const DESIGNED_BOX = 'Reach, trample\nWhenever this creature mutates, create a "Feather" token.';

/** What the fill's receipt holds: the plan's fields (lib/ai/generation-jobs.ts recordAiReceipt). */
const server = vi.hoisted(() => ({ receipt: null as Record<string, unknown> | null, locked: null as Record<string, unknown> | null }));

function stored(template: string) {
  return {
    id: CARD, owner_id: USER, title: "Gemrazer", slug: "gemrazer", game_system_id: GAME, cost: "{3}{G}", color_identity: ["green"],
    supertype: null, printed_types: null, card_type: "creature", subtypes: ["Beast"], tags: ["t"], rarity: "rare", rules_text: `${OWN_LINE}\nOld box`, flavor_text: null,
    power: "4", toughness: "4", loyalty: null, defense: null, artist_credit: "A", art_url: ART, art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template }, visibility: "private", back_face: null, back_card_id: null, source_scryfall_id: null, set_icon_url: null, set_icon_code: null,
    face_content: null, watermark: null, footer_text: null, updated_at: "2026-11-02T10:00:00.000Z",
  } as never;
}

beforeEach(() => {
  server.receipt = null;
  server.locked = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      if (url === "/api/ai/jobs") {
        const body = JSON.parse(init?.body ?? "{}") as { want: string[]; locked: Record<string, unknown> };
        server.locked = body.locked;
        model.answers = [
          [
            {
              title: "Gemrazer", cost: "{3}{G}", card_type: "creature", supertype: null, subtypes: ["Beast"], rarity: "rare", color_identity: ["green"],
              rules_text: DESIGNED_BOX, flavor_text: null, power: "4", toughness: "4", loyalty: null, defense: null, art_prompt: "A spiked beast.",
            },
          ],
        ];
        const { fields } = await designCardFill({ want: body.want as never, locked: body.locked as never, steer: {} });
        server.receipt = fields as Record<string, unknown>;
        return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      }
      if (String(url).startsWith("/api/ai/jobs/job-1/step")) {
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill: server.receipt }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD, slug: "gemrazer" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

async function fillAndSave(template: string) {
  render(<CardCreatorForm mode="edit" card={stored(template)} userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED} />);
  await click(screen.getByTestId("run-fill"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  const button = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
  await waitFor(() => expect(button().disabled).toBe(false));
  await click(button());
  await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
  return JSON.parse(JSON.stringify(actions.updateCardAction.mock.calls[0]![1])) as { rules_text?: string; ai_fields?: string[] };
}

describe("a rules-text fill on the mutate frame keeps its AI provenance (TODO 4.7's mutate)", () => {
  it("the server writes the box under the card's own line; the save claims rules_text and the receipt check keeps it", async () => {
    const sent = await fillAndSave("m15mutate");
    expect(server.locked?.mutate_text).toBe(`${OWN_LINE}\nOld box`);
    // The maker's line as they typed it; the box as print sets it.
    expect(sent.rules_text).toBe(`${OWN_LINE}\nReach, trample\nWhenever this creature mutates, create a “Feather” token.`);
    expect(sent.ai_fields).toContain("rules_text");
    // verifiedAiClaims' comparison: the receipt holds the same text.
    expect(aiFieldValue("rules_text", server.receipt!)).toBe(aiFieldValue("rules_text", sent));
  });

  it("on M15 the request and the fill are what they always were", async () => {
    const sent = await fillAndSave("m15");
    expect(server.locked).not.toHaveProperty("mutate_text");
    expect(sent.rules_text).toBe("Reach, trample\nWhenever this creature mutates, create a “Feather” token.");
    expect(sent.ai_fields).toContain("rules_text");
  });
});
