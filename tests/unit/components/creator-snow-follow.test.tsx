// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// The snow follow (owner 2026-12-01) through the REAL CardCreatorForm: a NEW
// card whose type words say Snow moves onto the snow dress of its frame where
// it is verified in its colour (m15 → m15snow, extended art → its snow dress,
// the land frame → m15snowland), and back to its base when the word goes —
// only off the dress the FOLLOW chose: a snow dress picked by hand stays.
// Where the words say Enchantment too the SNOW dress wins where it is
// verified (owner 2026-12-01), the Nyx dress where only it is. An edit and a
// remix never move a card. (The rule itself: tests/unit/creator/
// snow-follow.test.ts.)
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
vi.mock("@/lib/cards/dfc-adopt-actions", () => ({ adoptDfcBodiesAction: vi.fn() }));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn() }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: vi.fn(async () => ({ ok: true })) }));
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
vi.mock("@/components/creator/art-uploader", () => ({
  ArtUploader: (props: {
    fieldAnchor?: string;
    onArtChange: (next: { artUrl: string | null; artPosition: { focalX: number; focalY: number; scale: number } }) => void;
  }) => (
    <button
      type="button"
      data-field-anchor={props.fieldAnchor}
      data-art-stub={props.fieldAnchor}
      onClick={() => props.onArtChange({ artUrl: "https://example.com/front.png", artPosition: { focalX: 0.5, focalY: 0.5, scale: 1 } })}
    >
      set art
    </button>
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m", "l"];
const TEMPLATES = [
  "m15",
  "m15land",
  "m15snow",
  "m15snowland",
  "m15nyx",
  "extendedart",
  "extendedartsnow",
  "extendedartnyx",
  // The other kinds' standards, for a kind changed on the way.
  "m15artifact",
  "m15pw",
  "m15token",
  "saga",
];
const VERIFIED = TEMPLATES.flatMap((template) => EVERY_COLOUR.map((key) => frameComboKey(template as never, key)));
/** The snow dresses verified in no colour but white. */
const SNOW_WHITE_ONLY = VERIFIED.filter((key) => !/^(m15snow|m15snowland|extendedartsnow)\//.test(key) || key.endsWith("/w"));

type FormProps = Parameters<typeof CardCreatorForm>[0];
function renderForm(props: Partial<FormProps> = {}) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured={false}
      verifiedFrameKeys={VERIFIED}
      {...props}
    />,
  );
}

function storedCard(template: string, supertype: string): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Rimewood Stalker",
    slug: "rimewood-stalker",
    game_system_id: GAME,
    cost: "{2}{U}",
    color_identity: ["blue"],
    supertype,
    printed_types: null,
    card_type: "creature",
    subtypes: ["Wolf"],
    tags: ["test"],
    rarity: "rare",
    rules_text: "Vigilance",
    flavor_text: null,
    power: "2",
    toughness: "3",
    loyalty: null,
    defense: null,
    artist_credit: "Anya Vale",
    art_url: "https://example.com/front.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template },
    visibility: "private",
    back_face: null,
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-11-02T10:00:00.000Z",
  } as unknown as Card;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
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
const STEPS = [/^card/i, /^identity/i, /^text/i, /^publish/i];
/** Find an element on the step that shows it (the rail's button for the
 *  step in view is no button: it is tried as it stands first). */
async function reach<T extends Element>(find: () => T | null, what: string): Promise<T> {
  if (find()) return find()!;
  for (const step of STEPS) {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
    if (button) await click(button);
    if (find()) return find()!;
  }
  throw new Error(`not found anywhere: ${what}`);
}
async function type(name: string, value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>(`[name='${name}']`), name);
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
}
/** Type the front face's Types field by hand (the words; never a frame). */
async function typeTypes(value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>("[data-testid='types-field-input-front']"), "types field");
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
}
/** A chip of a named radio group. */
async function chip(group: string, label: RegExp) {
  const el = await reach(() => {
    const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
    return (Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined) ?? null;
  }, `${group} ${label}`);
  await click(el);
}
/** A Variations pick on the Card step (a chip's text is its label, then
 *  its description). */
async function variation(label: RegExp) {
  await chip("Frame variations", label);
}
async function setArt() {
  await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
}
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
async function saved(action: "createCardAction" | "updateCardAction" = "createCardAction") {
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  await click(saveButton());
  await waitFor(() => expect(actions[action]).toHaveBeenCalledTimes(1));
  const call = actions[action].mock.calls[0];
  return JSON.parse(JSON.stringify(action === "createCardAction" ? call[0] : call[1])) as {
    supertype?: string | null;
    card_type?: string;
    frame_style?: { template?: string };
  };
}
const templateOf = async () => (await saved()).frame_style?.template;

/** A new card of the kind, in a colour, with what a public save needs. */
async function newCard(kind: RegExp | null, colour: RegExp = /^blue/i, props: Partial<FormProps> = {}) {
  renderForm(props);
  if (kind) await chip("Card type", kind);
  await chip("Color identity", colour);
  await type("title", "Rimewood Stalker");
  await setArt();
}

describe("a NEW card follows the Snow word onto the snow dress", () => {
  it("a creature on Standard: Snow → the Snow frame", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    const payload = await saved();
    expect(payload.supertype).toBe("Snow");
    expect(payload.frame_style?.template).toBe("m15snow");
  });

  it.each([
    [/^instant/i, "Snow Instant"],
    [/^sorcery/i, "Snow Sorcery"],
  ])("a spell too (%s)", async (kind, typed) => {
    await newCard(kind);
    await typeTypes(typed);
    expect(await templateOf()).toBe("m15snow");
  });

  it("a land on the Land frame: Snow → the Snow Land frame", async () => {
    await newCard(/^land/i, /^green/i);
    await typeTypes("Snow Land");
    expect(await templateOf()).toBe("m15snowland");
  });

  it("a creature on Extended Art: Snow → Extended Art Snow", async () => {
    await newCard(null);
    await variation(/^Extended ArtArt to/);
    await typeTypes("Snow Creature");
    expect(await templateOf()).toBe("extendedartsnow");
  });

  it("the word goes: back to the frame the follow left", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await typeTypes("Creature");
    expect(await templateOf()).toBe("m15");
  });

  it("…and from extended art's snow dress, back to Extended Art", async () => {
    await newCard(null);
    await variation(/^Extended ArtArt to/);
    await typeTypes("Legendary Snow Creature");
    await typeTypes("Legendary Creature");
    expect(await templateOf()).toBe("extendedart");
  });

  it("never where the snow dress isn't verified in the card's colour", async () => {
    await newCard(null, /^blue/i, { verifiedFrameKeys: SNOW_WHITE_ONLY });
    await typeTypes("Snow Creature");
    expect(await templateOf()).toBe("m15");
  });
});

describe("a frame the follow didn't choose stays", () => {
  it("Snow picked by hand on a card that says no Snow: the word comes and goes, the frame stays", async () => {
    await newCard(null);
    await variation(/^SnowSame layout/);
    await typeTypes("Snow Creature");
    await typeTypes("Creature");
    expect(await templateOf()).toBe("m15snow");
  });

  it("Standard picked by hand after the follow: the pick sticks while the word stays", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^StandardThe plain/);
    await typeTypes("Legendary Snow Creature");
    expect(await templateOf()).toBe("m15");
  });

  it("the follow's dress, then the maker picks it again by hand off another frame: the word going leaves it", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^StandardThe plain/);
    await variation(/^SnowSame layout/);
    await typeTypes("Creature");
    expect(await templateOf()).toBe("m15snow");
  });
});

describe("Snow wins over Nyx where the words say Enchantment too (owner 2026-12-01)", () => {
  it("Snow Enchantment Creature typed at once: the Snow frame", async () => {
    await newCard(null);
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe("m15snow");
  });

  it("Snow first, Enchantment after: the card stays on the follow's Snow frame", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe("m15snow");
  });

  it("Enchantment first (the Nyx follow's Nyx), Snow after: on to the Snow frame", async () => {
    await newCard(null);
    await typeTypes("Enchantment Creature");
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe("m15snow");
  });

  it("a new Enchantment (the kind, on Nyx by the Nyx follow): Snow typed → the Snow frame", async () => {
    await newCard(/^enchantment/i);
    await typeTypes("Snow Enchantment");
    expect(await templateOf()).toBe("m15snow");
  });

  it("Snow taken off the follow's Snow frame while the words say Enchantment: back to Standard, then on to Nyx", async () => {
    await newCard(null);
    await typeTypes("Snow Enchantment Creature");
    await typeTypes("Enchantment Creature");
    expect(await templateOf()).toBe("m15nyx");
  });

  it("…and Enchantment taken off after that: the Nyx follow's way back, then Snow nowhere (the word is gone)", async () => {
    await newCard(null);
    await typeTypes("Snow Enchantment Creature");
    await typeTypes("Enchantment Creature");
    await typeTypes("Creature");
    expect(await templateOf()).toBe("m15");
  });

  it("extended art: Snow Enchantment Creature → Extended Art Snow", async () => {
    await newCard(null);
    await variation(/^Extended ArtArt to/);
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe("extendedartsnow");
  });

  it("Nyx picked by HAND, then Snow typed: the pick stays", async () => {
    await newCard(null);
    await variation(/^Nyx/);
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe("m15nyx");
  });
});

// The four verification states of a Snow Enchantment Creature: the creator
// lands where resolveGeneratedFrame and the AI deck land it
// (tests/unit/creator/snow-follow.test.ts holds the same table).
const STATES = [
  ["both verified", [], "m15snow"],
  ["the snow frame alone", ["m15nyx"], "m15snow"],
  ["the Nyx frame alone", ["m15snow"], "m15nyx"],
  ["neither", ["m15snow", "m15nyx"], "m15"],
] as const;
describe("a Snow Enchantment Creature in every verification state", () => {
  it.each(STATES)("%s (unverified: %j) → %s", async (_name, unverified, landing) => {
    const keys = VERIFIED.filter((key) => !unverified.some((t) => key.startsWith(`${t}/`)));
    await newCard(null, /^blue/i, { verifiedFrameKeys: keys });
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe(landing);
  });
});

// The independent check of #849: a frame that BORROWS the word Enchantment
// (Nyx, Extended Art Nyx) writes it into the type words, and picking another
// frame takes the borrowed word out again AFTER the pick
// (components/creator/borrowed-words.tsx). That change of the words is no
// reason to follow: the maker's last pick stands while the Snow word stays.
describe("a pick sticks when a borrowed Enchantment leaves with it", () => {
  it("the follow's Snow → Nyx by hand → Standard by hand: Standard", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^Nyx/);
    await variation(/^StandardThe plain/);
    const payload = await saved();
    expect(payload.supertype).toBe("Snow");
    expect(payload.frame_style?.template).toBe("m15");
  });

  it("the follow's Snow → Standard → Nyx → Standard: Standard", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^StandardThe plain/);
    await variation(/^Nyx/);
    await variation(/^StandardThe plain/);
    expect(await templateOf()).toBe("m15");
  });

  it("Snow picked by hand → Nyx → Standard: Standard", async () => {
    await newCard(null);
    await variation(/^SnowSame layout/);
    await typeTypes("Snow Creature");
    await variation(/^Nyx/);
    await variation(/^StandardThe plain/);
    expect(await templateOf()).toBe("m15");
  });

  it("extended art: the follow's Extended Art Snow → Extended Art Nyx → Extended Art: Extended Art", async () => {
    await newCard(null);
    await variation(/^Extended ArtArt to/);
    await typeTypes("Snow Creature");
    await variation(/^Extended Art NyxArt to/);
    await variation(/^Extended ArtArt to/);
    expect(await templateOf()).toBe("extendedart");
  });

  it("(control) a creature that says no Snow: Nyx → Standard is Standard", async () => {
    await newCard(null);
    await variation(/^Nyx/);
    await variation(/^StandardThe plain/);
    expect(await templateOf()).toBe("m15");
  });

  it("(control) the follow's Snow, then Nyx picked by hand: Nyx", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^Nyx/);
    expect(await templateOf()).toBe("m15nyx");
  });

  it("(control) Nyx picked by hand, then the word Enchantment TYPED away: the Nyx follow leaves Nyx and the snow follow takes the card", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^Nyx/);
    await typeTypes("Snow Creature");
    expect(await templateOf()).toBe("m15snow");
  });
});

// The re-check of #849's Snow-wins round. (1) A kind change sets the frame
// and the card type in ONE render, and the Nyx follow moves the card in that
// commit: the follow's memory must read the form's own frame, or the Nyx
// dress the Nyx follow chose reads as the maker's and Snow typed after it
// leaves the card on Nyx. (3) Enchantment typed onto a Snow card on its
// base frame takes wordDressFor's answer from there — the snow dress where
// verified — wherever the card got its base from (the owner's "Snow wins").
describe("a kind changed on the way, then Snow typed: the snow dress", () => {
  it.each([
    ["Artifact", /^artifact/i],
    ["Land", /^land/i],
    ["Planeswalker", /^planeswalker/i],
    ["Token", /^token/i],
  ])("%s kind → Enchantment kind → \"Snow Enchantment\": Snow", async (_name, first) => {
    await newCard(first);
    await chip("Card type", /^enchantment/i);
    await typeTypes("Snow Enchantment");
    expect(await templateOf()).toBe("m15snow");
  });

  it("a creature typed \"Enchantment Creature\" (the Nyx follow's Nyx) → Enchantment kind → \"Snow Enchantment\": Snow", async () => {
    await newCard(null);
    await typeTypes("Enchantment Creature");
    await chip("Card type", /^enchantment/i);
    await typeTypes("Snow Enchantment");
    expect(await templateOf()).toBe("m15snow");
  });
});

describe("Enchantment typed onto a Snow card on its base frame: the snow dress (Snow wins)", () => {
  it("the follow's Snow → Standard by hand → \"Snow Enchantment Creature\": Snow", async () => {
    await newCard(null);
    await typeTypes("Snow Creature");
    await variation(/^StandardThe plain/);
    await typeTypes("Snow Enchantment Creature");
    expect(await templateOf()).toBe("m15snow");
  });

  it("snow verified in blue only: a white Snow Creature stays Standard, turned blue, then Enchantment typed: Snow", async () => {
    const blueSnowOnly = VERIFIED.filter((key) => !/^(m15snow|m15snowland|extendedartsnow)\//.test(key) || key.endsWith("/u"));
    await newCard(null, /^white/i, { verifiedFrameKeys: blueSnowOnly });
    await typeTypes("Snow Creature");
    await chip("Color identity", /^white/i);
    await chip("Color identity", /^blue/i);
    await typeTypes("Snow Enchantment Creature");
    const payload = await saved();
    expect(payload.frame_style?.template).toBe("m15snow");
  });

  it("an imported snow printing on Standard, then Enchantment typed: Snow", async () => {
    await newCard(null);
    // A Snow Creature printed on the plain 2015 frame (no snow frame
    // effect — MH1's look; a made-up printing): the real mapper, finalized
    // against VERIFIED, lands it on Standard.
    const printing = scryfallCardSchema.parse({
      id: "55555555-5555-4555-8555-555555555555",
      name: "Rimewood Stalker",
      layout: "normal",
      set: "tst",
      set_name: "Test",
      set_type: "expansion",
      collector_number: "1",
      frame: "2015",
      frame_effects: [],
      border_color: "black",
      full_art: false,
      textless: false,
      promo_types: [],
      keywords: [],
      type_line: "Snow Creature — Wolf",
      mana_cost: "{2}{U}",
      colors: ["U"],
      color_identity: ["U"],
      oracle_text: "Vigilance",
      power: "2",
      toughness: "3",
    });
    const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), new Set(VERIFIED));
    expect({ supertype: patch.supertype, template: patch.frame_template }).toEqual({ supertype: "Snow", template: "m15" });
    importer.payload = { patch: JSON.parse(JSON.stringify(patch)), importedArtUrl: null, source: { name: printing.name, scryfallUri: null } };
    await click(await reach(() => document.querySelector("[data-testid='import-apply']"), "import"));
    await typeTypes("Snow Enchantment Creature");
    await setArt();
    expect(await templateOf()).toBe("m15snow");
  });

  it("(control) the same words typed once more change nothing: a pick sticks while the question stays", async () => {
    await newCard(null);
    await typeTypes("Snow Enchantment Creature");
    await variation(/^StandardThe plain/);
    await typeTypes("Legendary Snow Enchantment Creature");
    expect(await templateOf()).toBe("m15");
  });
});

describe("an edit and a remix never move a card", () => {
  it("a stored Snow creature on Standard opened for an edit sends no frame", async () => {
    renderForm({ mode: "edit", card: storedCard("m15", "Snow") });
    await type("flavor_text", "It hunts by the frost's light.");
    const payload = await saved("updateCardAction");
    expect(payload).not.toHaveProperty("frame_style");
  });

  it("a remix of a Snow creature on Standard keeps Standard", async () => {
    renderForm({ mode: "remix", card: storedCard("m15", "Snow") });
    await type("title", "Rimewood Stalker, Remade");
    expect(await templateOf()).toBe("m15");
  });
});
