// @vitest-environment happy-dom
import { printTypography } from "@/lib/validation/print-typography";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import walkPrintings from "../creator/fixtures/walkthrough-printings.json";
import importPrintings from "../scryfall/fixtures/import-printings.json";
import {
  FRAME_COLOR_KEYS,
  frameComboKey,
  type FrameColorKey,
} from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// "Walk the stepper" (TODO 2.2) on REAL printings: the seed comes from the
// compare view's own payload (buildFrameComparePayload → the import mapper,
// second face included) and lands in the real CardCreatorForm through the
// user's import handler. Every layout frame the spec names — battle,
// adventure, saga, split, flip, aftermath — walks its registry reference and
// must land on the frame AND colour under test with its second face, on the
// Card step, without a "wrong colour" toast.
//
// Fixtures are real Scryfall payloads (/cards/:id, captured once on
// 2026-09-28 for the references the import fixtures lack — 40K #126 on
// 2026-10-06 for TODO 4.21c's gold saga, TKLD #2 on
// 2026-09-29, after TODO 4.49's token re-pin, and TDOM #2 / TXLN #7 (with
// their rules text) for 4.49 (b)'s text-box tokens, the six full-art
// token references of 4.48 / 4.50 (2026-09-29, with their text), M21
// #280 / #281 for 4.33's borderless planeswalkers (2026-09-29), TFDN #25
// (2026-09-29) for 4.52's emblem and MH2 #123 / #60 and C16 #239
// (2026-10-06) for 4.21b's split references, GRN #221 (2026-11-30) for
// split/m's gold-half reference; the rest reuse
// tests/unit/scryfall/fixtures/import-printings.json), trimmed like those to
// identity + the frame fields (no rules or flavour text) and parsed through
// the routes' zod schema. No network. The walk's skins/treatments ride the
// same path; the five whose registry default is already a fixture are here.
// ---------------------------------------------------------------------------

const fixtures = vi.hoisted(() => ({ byId: new Map<string, unknown>() }));

/** TAFR #22 Tomb of Annihilation, the moss row's reference (frame-references.json). */
const TOMB_PNG = "https://cards.scryfall.io/png/front/7/0/70b284bd-7a8f-4b60-8238-f746bdc5b236.png";
const TOMB = {
  id: "70b284bd-7a8f-4b60-8238-f746bdc5b236",
  name: "Tomb of Annihilation",
  layout: "token",
  set: "tafr",
  set_type: "token",
  collector_number: "22",
  rarity: "common",
  frame: "2015",
  border_color: "black",
  type_line: "Dungeon",
  oracle_text: "Trapped Entry — Each player loses 1 life. (Leads to: Oubliette)\nOubliette — Discard a card.",
  colors: [],
  color_identity: [],
  image_status: "highres_scan",
  image_uris: { png: TOMB_PNG, normal: TOMB_PNG, large: TOMB_PNG, art_crop: TOMB_PNG },
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cards/frame-reviews", () => ({
  getFrameReviews: async () => new Map(),
}));
vi.mock("@/lib/scryfall/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall/client")>();
  return {
    ...actual,
    getCardById: async (id: string) => {
      const raw = fixtures.byId.get(id);
      return raw ? actual.scryfallCardSchema.parse(raw) : null;
    },
  };
});

const toast = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  message: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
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
vi.mock("@/components/billing/upgrade-modal-provider", () => ({
  useUpgradeModal: () => ({ open: vi.fn() }),
}));
vi.mock("@/components/billing/credit-confirm-provider", () => ({
  useCreditConfirm: () => async () => true,
}));
vi.mock("@/lib/cards/actions", () => ({
  createCardAction: vi.fn(),
  updateCardAction: vi.fn(),
}));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn() }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: () => null,
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: {
    title?: string;
    frameStyle?: { template?: string; dungeonTone?: string };
    cardType?: string;
    colorIdentity?: string[];
    backFace?: { title?: string } | null;
  }) => (
    <div
      data-testid="card-preview"
      data-title={props.title ?? ""}
      data-template={props.frameStyle?.template ?? ""}
      data-dungeon-tone={props.frameStyle?.dungeonTone ?? ""}
      data-card-type={props.cardType ?? ""}
      data-colors={(props.colorIdentity ?? []).join(",")}
      data-back-title={props.backFace?.title ?? ""}
    />
  ),
}));

import { buildFrameWalkthrough } from "@/lib/creator/frame-walkthrough";
import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import type { ColorIdentity, GameSystem } from "@/types/card";

for (const raw of [...Object.values(walkPrintings), ...Object.values(importPrintings)]) {
  fixtures.byId.set((raw as { id: string }).id, raw);
}

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const ALL_KEYS = FRAME_TEMPLATE_VALUES.flatMap((t) =>
  FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)),
);
// Only the M15 standard is "verified" — every layout walk is a preview.
const PUBLISHED = FRAME_COLOR_KEYS.map((k) => frameComboKey("m15", k));

function preview() {
  const el = screen.getAllByTestId("card-preview")[0];
  return {
    title: el.dataset.title ?? "",
    template: el.dataset.template ?? "",
    colors: (el.dataset.colors ?? "").split(",").filter(Boolean) as ColorIdentity[],
    backTitle: el.dataset.backTitle ?? "",
  };
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of Object.values(toast)) fn.mockReset();
});

// template, colour, the registry reference's front name, its second face.
const CASES: Array<[FrameTemplate, FrameColorKey, string, string]> = [
  ["adventure", "g", "Lovestruck Beast", "Heart's Desire"],
  ["adventure", "r", "Bonecrusher Giant", "Stomp"],
  ["battle", "r", "Invasion of Mercadia", "Kyren Flamewright"],
  ["battle", "c", "Invasion of Ravnica", "Guildpact Paragon"],
  // TODO 4.21b's references: the two mono-colour M15 splits (MH2 #123, MH2
  // #60), and since 2026-11-30 split/m's GRN #221 Assure // Assemble — a
  // hybrid // gold split whose gold half (Assemble) the owner compares; C16
  // #239, the frame's 2016 arrangement, left the registry.
  ["split", "r", "Fast", "Furious"],
  ["split", "u", "Said", "Done"],
  ["split", "m", "Assure", "Assemble"],
  ["aftermath", "r", "Insult", "Injury"],
  // aftermath/m has no reference since the 4.21a follow-up (its HOU
  // stand-ins were dropped: no gold // gold print exists, TODO 4.26).
  // The two M15-frame flip prints (TODO 4.21a's references): C18 #134 and
  // CM2 #71.
  ["flip", "g", "Budoka Gardener", "Dokai, Weaver of Life"],
  ["flip", "b", "Nezumi Graverobber", "Nighteyes the Desecrator"],
  // The gold saga's reference since TODO 4.21c: 40K #126, a three-colour
  // print on the plain gold frame (NEO's The Kami War is a transforming saga
  // with an enchantment frame effect — 5.5's).
  ["saga", "m", "The Horus Heresy", ""],
  ["saga", "c", "Urza's Saga", ""],
  // Skins and treatments whose registry default is in the import fixtures.
  ["m15artifact", "c", "Solemn Simulacrum", ""],
  ["m15land", "m", "Command Tower", ""],
  ["m15snowland", "u", "Snow-Covered Island", ""],
  ["m15devoid", "w", "Eldrazi Displacer", ""],
  // TKLD #2 since TODO 4.49's re-pin (the TMSH Treasure is an M20+ print).
  ["m15tokenartifact", "c", "Construct", ""],
  // TODO 4.49 (b)'s unverified text-box tokens: the walk reaches them
  // (TDOM #2 Knight, TXLN #7 Treasure — captured with their rules text, so
  // the registry names the text-box frame too).
  ["m15tokentext", "w", "Knight", ""],
  ["m15tokenartifacttext", "c", "Treasure", ""],
  // TODO 4.33's unverified borderless planeswalkers (M21 #280 / #281,
  // captured with their rules text): the walk lands on the frame under
  // test, the tall one included — the row follow never moves it.
  ["m15borderlesspw", "w", "Basri Ket", ""],
  ["m15borderlesspwtall", "u", "Teferi, Master of Time", ""],
  // TODO 4.52's unverified emblem frame: its reference TFDN #25 lands on the
  // emblem kind with the walker's name (Scryfall's "Vivien Reid Emblem").
  ["emblem", "c", "Vivien Reid", ""],
  // TODO 4.48 / 4.50's unverified full-art tokens: every height and its
  // artifact template, from their measured references (TFDN #6 Soldier,
  // TFDN #27 Cat, TBLB #5 Warren Warleader; TDSK #7 Toy, TFDN #23 Treasure,
  // TLCI #17 Map) — captured with their text, so the registry's height rule
  // names the height they print.
  ["m20token", "w", "Soldier", ""],
  ["m20tokentext", "w", "Cat", ""],
  ["m20tokentall", "w", "Warren Warleader", ""],
  ["m20tokenartifact", "w", "Toy", ""],
  ["m20tokenartifacttext", "c", "Treasure", ""],
  ["m20tokenartifacttall", "c", "Map", ""],
];

describe("walking a layout frame from its real reference printing", () => {
  it.each(CASES)("%s/%s → %s", async (template, colorKey, front, back) => {
    const walkthrough = await buildFrameWalkthrough({
      template,
      color: colorKey,
      seed: "reference",
    });
    expect(walkthrough?.seed?.fromReference).toBe(true);

    render(
      <CardCreatorForm
        mode="create"
        userId={USER}
        ownerUsername="tester"
        gameSystems={[{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem]}
        aiConfigured
        verifiedFrameKeys={ALL_KEYS}
        framePreview={{ param: "all", publishedKeys: PUBLISHED, walkthrough }}
      />,
    );

    // The seed is an import: its names land as the card prints them (TODO
    // 6.11 — "Urza’s Saga", "Heart’s Desire").
    await waitFor(() => expect(preview().title).toBe(printTypography(front, "name")));
    const shown = preview();
    expect(shown.template).toBe(template);
    expect(pickFrameColorKey(shown.colors)).toBe(colorKey);
    expect(shown.backTitle).toBe(printTypography(back, "name"));
    // The walk starts on the Card step and never announces another colour
    // or a substituted frame.
    expect(document.querySelector('[aria-current="step"]')?.textContent?.trim()).toBe("Card");
    expect(toast.info).not.toHaveBeenCalled();
    // The save is a frame preview (the walk's rule).
    expect(screen.getByTestId("frame-preview-save")).toBeTruthy();
  });
});

// TODO 4.86 — the independent check's finding 1: a dungeon row's colour key
// is its stone's TONE. Walked, the card is colourless on that tone's master
// (the preview's frame_style.dungeonTone), never on stone with a colour.
describe("walking the dungeon frame", () => {
  // The re-check: the DEFAULT walk seeds from the reference printing — Tomb
  // of Annihilation for moss. Since PR 3 imports it as the dungeon it is
  // (TODO 4.86), the walk is that printing: a dungeon on its own stone,
  // never the form's default creature on the dungeon frame. (Before PR 3 it
  // walked the sample.)
  it("from its reference printing: the printing itself, a dungeon on its stone", async () => {
    fixtures.byId.set(TOMB.id, TOMB);
    const walkthrough = await buildFrameWalkthrough({ template: "dungeon", color: "g", seed: "reference" });
    expect(walkthrough?.seed?.fromReference).toBe(true);
    expect(walkthrough?.seed?.patch.card_type).toBe("dungeon");
    expect(walkthrough?.seed?.patch.printed_dungeon_tone).toBe("moss");
    expect(walkthrough?.seed?.patch.rules_text).toBe(TOMB.oracle_text);
    expect(walkthrough?.note).toMatch(/prefilled from Tomb of Annihilation \(TAFR\)/);
    render(
      <CardCreatorForm
        mode="create"
        userId={USER}
        ownerUsername="tester"
        gameSystems={[{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem]}
        aiConfigured
        verifiedFrameKeys={ALL_KEYS}
        framePreview={{ param: "all", publishedKeys: PUBLISHED, walkthrough }}
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId("card-preview")[0]!.dataset.dungeonTone).toBe("moss"));
    const el = screen.getAllByTestId("card-preview")[0]!;
    expect(el.dataset.cardType).toBe("dungeon");
    expect(el.dataset.template).toBe("dungeon");
    expect(toast.info).not.toHaveBeenCalled();
  });

  it.each([["u", "slate"], ["g", "moss"], ["b", "amethyst"]] as const)("dungeon/%s → the %s stone, colourless", async (colorKey, tone) => {
    const walkthrough = await buildFrameWalkthrough({ template: "dungeon", color: colorKey, seed: "sample" });
    render(
      <CardCreatorForm
        mode="create"
        userId={USER}
        ownerUsername="tester"
        gameSystems={[{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem]}
        aiConfigured
        verifiedFrameKeys={ALL_KEYS}
        framePreview={{ param: "all", publishedKeys: PUBLISHED, walkthrough }}
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId("card-preview")[0]!.dataset.dungeonTone).toBe(tone));
    const el = screen.getAllByTestId("card-preview")[0]!;
    expect(el.dataset.template).toBe("dungeon");
    expect(el.dataset.colors).toBe("colorless");
    // The walk names no other "colour".
    expect(toast.info).not.toHaveBeenCalled();
  });
});
