// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// Room PR 2c (owner decision 5 of 2026-12-02): every printed Room is an
// "Enchantment — Room", so a NEW card that picks the Room kind starts with
// "Room" in its subtypes — a word the pick wrote, remembered by the creator
// form's borrowed-words memory (its SUBTYPE twin,
// components/creator/borrowed-words.tsx), so it leaves with the kind:
//   • picked: "Room" after the card's other subtypes; leaving the kind takes
//     it out again — only if the pick wrote it;
//   • a hand edit of the Subtypes field (or the Types field's dash) makes the
//     words the maker's: they stay;
//   • another card — an import, an AI fill, an idea, Start over — forgets: an
//     imported Room's own "Room" is never taken out;
//   • an edit or a remix never writes or removes it.
// Through the real CardCreatorForm.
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
// The import dialog needs Scryfall: ONE button that hands the form the
// payload the test set, through the same `onImport`.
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
// The ideas dialog: ONE button handing the form an idea's subtypes.
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: { subtypes_text: string }) => void }) => (
    <button type="button" data-testid="idea-apply" onClick={() => props.onApply({ subtypes_text: "Room" })}>
      apply idea
    </button>
  ),
}));
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="card-preview" /> }));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import roomFixture from "../scryfall/fixtures/room-printings.json";
import { createBorrowedWordSeeds } from "@/components/creator/borrowed-words";
import { subtypesHaveWord, withSubtypeWord, withoutSubtypeWord, kindSubtypeWord } from "@/lib/creator/card-kinds";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["m15", "m15artifact", "room"].flatMap((template) => ["w", "u", "b", "r", "g", "c", "m"].map((key) => frameComboKey(template, key)));

type FormProps = Parameters<typeof CardCreatorForm>[0];
const renderForm = (props: Partial<FormProps> = {}) =>
  render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured={false} verifiedFrameKeys={VERIFIED} {...props} />);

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
const CARD = /^card/i;
const IDENTITY = /^identity/i;
async function goTo(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  if (!button) throw new Error(`no step ${step}`);
  await click(button);
}
async function reach<T extends Element>(find: () => T | null, what: string): Promise<T> {
  if (find()) return find()!;
  for (const step of [CARD, IDENTITY, /^text/i, /^publish/i]) {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
    if (button) await click(button);
    if (find()) return find()!;
  }
  throw new Error(`not found anywhere: ${what}`);
}
async function chip(group: string, label: RegExp) {
  const el = await reach(() => {
    const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
    return (Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined) ?? null;
  }, `${group} ${label}`);
  await click(el);
}
/** Pick a kind; a Room whose right door holds words asks first (the
 *  second part's loss dialog) — confirmed. */
async function kind(label: RegExp) {
  await chip("Card type", label);
  const loss = screen.queryByTestId("second-part-loss-dialog");
  if (loss) await click(within(loss).getAllByRole("button").find((b) => !/^cancel$/i.test(b.textContent?.trim() ?? ""))!);
}
const subtypesInput = () => document.querySelector<HTMLInputElement>("[name='subtypes_text']");
/** What the front face's Subtypes field shows (the Identity step). */
async function subtypes() {
  return (await reach(subtypesInput, "subtypes field")).value;
}
/** Type the Subtypes field by hand. */
async function typeSubtypes(value: string) {
  const el = await reach(subtypesInput, "subtypes field");
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
}

describe("a new Room says Room (Room PR 2c)", () => {
  it("the Room kind's pick writes \"Room\" into the subtypes, and leaving the kind takes it out", async () => {
    renderForm();
    expect(await subtypes()).toBe("");
    await kind(/^Room/);
    expect(await subtypes()).toBe("Room");
    // A step change keeps it: the card is still a Room.
    await goTo(CARD);
    await goTo(IDENTITY);
    expect(await subtypes()).toBe("Room");
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("");
  });

  it("it goes after the card's other subtypes, and only it leaves", async () => {
    renderForm();
    await kind(/^Enchantment/);
    await typeSubtypes("Aura");
    await kind(/^Room/);
    expect(await subtypes()).toBe("Aura, Room");
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("Aura");
  });

  it("a \"Room\" typed BEFORE the pick was never the pick's: it is not doubled, and it stays", async () => {
    renderForm();
    await kind(/^Enchantment/);
    await typeSubtypes("Room");
    await kind(/^Room/);
    expect(await subtypes()).toBe("Room");
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("Room");
  });

  it("typed by hand after the pick, the subtypes are the maker's: leaving the kind keeps them", async () => {
    renderForm();
    await kind(/^Room/);
    await typeSubtypes("Room, Haunt");
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("Room, Haunt");
  });

  it("the word comes back with the kind: Room, away, Room again", async () => {
    renderForm();
    await kind(/^Room/);
    await kind(/^Creature/);
    expect(await subtypes()).toBe("");
    await kind(/^Room/);
    expect(await subtypes()).toBe("Room");
  });

  it("an idea that writes the subtypes makes them the idea's: its \"Room\" stays when the kind is left", async () => {
    renderForm();
    await kind(/^Room/);
    await reach(() => screen.queryByTestId("idea-apply"), "idea button");
    await click(screen.getByTestId("idea-apply")); // subtypes "Room"
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("Room");
  });

  it("Start over forgets: nothing is taken out of the next card", async () => {
    renderForm();
    await kind(/^Room/);
    await reach(() => screen.queryByRole("button", { name: /Start over/ }), "start over");
    await click(screen.getByRole("button", { name: /Start over/ }));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Start over/ }));
    expect(await subtypes()).toBe("");
    await kind(/^Enchantment/);
    await typeSubtypes("Room");
    await kind(/^Creature/);
    expect(await subtypes()).toBe("Room");
  });

  it("an imported Room's own \"Room\" is never taken out — not even by a memory made before it", async () => {
    renderForm();
    await kind(/^Room/); // the pick's "Room", remembered
    const printing = (roomFixture as unknown as { printings: Record<string, ScryfallCard> }).printings["dsk-3"]!;
    const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), new Set(VERIFIED));
    expect(patch.kind).toBe("room");
    expect(patch.subtypes_text).toBe("Room");
    importer.payload = { patch: JSON.parse(JSON.stringify(patch)), importedArtUrl: null, source: { name: printing.name, scryfallUri: null } };
    await reach(() => screen.queryByTestId("import-apply"), "import button");
    await click(screen.getByTestId("import-apply"));
    expect(await subtypes()).toBe("Room");
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("Room");
  });

  it("the saved Room says Room — and its right door the left door's line", async () => {
    renderForm();
    await kind(/^Room/);
    await chip("Color identity", /^white/i);
    await reach(() => document.querySelector<HTMLInputElement>("[name='title']"), "title");
    await act(async () => {
      fireEvent.change(document.querySelector<HTMLInputElement>("[name='title']")!, { target: { value: "Mildewed Study" } });
    });
    await goTo(/^publish/i);
    const draft = await waitFor(() => {
      const el = document.querySelector("[data-testid='save-as-draft']");
      if (!el) throw new Error("no draft toggle");
      return el;
    });
    await click(draft);
    const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    await click(save());
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as { subtypes: string[]; back_face: { subtypes: string[] } };
    expect(payload.subtypes).toEqual(["Room"]);
    expect(payload.back_face.subtypes).toEqual(["Room"]);
  }, 60_000);
});

// The independent check's two findings (2026-12-20): the pick wrote "Room"
// before the Land kind's basic auto-identity judged the card, so Land → Room
// left a Room named "Forest" and Room → Land started no basic; and it wrote
// the words without their styled twin, so the maker's italic subtypes were
// dropped from the save.
describe("the pick beside the land's basic and the italic subtypes", () => {
  const WITH_LAND = [...VERIFIED, ...["m15land", "prototype"].flatMap((template) => ["w", "u", "b", "r", "g", "c", "m"].map((key) => frameComboKey(template, key)))];
  const supertypeOf = () => document.querySelector<HTMLInputElement>("[name='supertype']")?.value ?? null;
  const titleValue = async () => (await reach(() => document.querySelector<HTMLInputElement>("[name='title']"), "title")).value;

  it("Land → Room clears the basic's seed, as for any kind — never a Room named Forest", async () => {
    renderForm({ verifiedFrameKeys: WITH_LAND });
    await chip("Color identity", /^green/i);
    await kind(/^Land/);
    expect(await titleValue()).toBe("Forest");
    await kind(/^Room/);
    expect(await titleValue()).toBe("");
    expect(await subtypes()).toBe("Room");
  }, 60_000);

  it("Room → Land: the pick's \"Room\" is the kind's, so the land still starts on its basic", async () => {
    renderForm({ verifiedFrameKeys: WITH_LAND });
    await chip("Color identity", /^green/i);
    await kind(/^Room/);
    expect(await subtypes()).toBe("Room");
    await kind(/^Land/);
    expect(await titleValue()).toBe("Forest");
    expect(await subtypes()).toBe("Forest");
  }, 60_000);

  // The Prototype kind's "Artifact" (TODO 4.7) had the same bug on main —
  // fixed with it (owner 2026-12-20).
  it("Land → Prototype clears the basic's seed too — never a Prototype named Forest", async () => {
    renderForm({ verifiedFrameKeys: WITH_LAND });
    await chip("Color identity", /^green/i);
    await kind(/^Land/);
    expect(await titleValue()).toBe("Forest");
    await kind(/^Prototype/);
    expect(await titleValue()).toBe("");
    expect(await subtypes()).toBe("");
  }, 60_000);

  it("Prototype → Land: the pick's \"Artifact\" is the kind's, so the land still starts on its basic", async () => {
    renderForm({ verifiedFrameKeys: WITH_LAND });
    await chip("Color identity", /^green/i);
    await kind(/^Prototype/);
    await kind(/^Land/);
    expect(await titleValue()).toBe("Forest");
    expect(await subtypes()).toBe("Forest");
    const supertype = supertypeOf();
    if (supertype !== null) expect(supertype).not.toMatch(/Artifact/);
  }, 60_000);

  it("the maker's italic subtypes stay styled through the pick and the leave, and are saved styled", async () => {
    renderForm();
    await kind(/^Enchantment/);
    await chip("Color identity", /^white/i);
    await typeSubtypes("*Haunt*");
    await kind(/^Room/);
    expect(await subtypes()).toBe("*Haunt*, Room");
    await kind(/^Enchantment/);
    expect(await subtypes()).toBe("*Haunt*");
    await kind(/^Room/);
    await reach(() => document.querySelector<HTMLInputElement>("[name='title']"), "title");
    await act(async () => {
      fireEvent.change(document.querySelector<HTMLInputElement>("[name='title']")!, { target: { value: "Mildewed Study" } });
    });
    await goTo(/^publish/i);
    const draft = await waitFor(() => {
      const el = document.querySelector("[data-testid='save-as-draft']");
      if (!el) throw new Error("no draft toggle");
      return el;
    });
    await click(draft);
    const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    await click(save());
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as { subtypes: string[]; printed_subtypes?: string };
    expect(payload.subtypes).toEqual(["Haunt", "Room"]);
    expect(payload.printed_subtypes).toBe("*Haunt* Room");
  }, 60_000);
});

describe("an edit and a remix of a stored Room are untouched", () => {
  const storedRoom = (subtypes: string[]): Card =>
    ({
      id: CARD_ID,
      owner_id: USER,
      title: "Mildewed Study",
      slug: "mildewed-study",
      game_system_id: GAME,
      cost: "{1}{W}",
      color_identity: ["white"],
      supertype: null,
      printed_types: null,
      card_type: "enchantment",
      subtypes,
      tags: [],
      rarity: "uncommon",
      rules_text: "When you unlock this door, you gain 3 life.",
      flavor_text: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artist_credit: "Anya Vale",
      art_url: "https://example.com/front.png",
      art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
      frame_style: { finish: "regular", template: "room" },
      visibility: "private",
      back_face: { title: "Hall of Portraits", cost: "{3}{W}", card_type: "enchantment", subtypes, rules_text: "When you unlock this door, draw a card." },
      back_card_id: null,
      source_scryfall_id: null,
      set_icon_url: null,
      set_icon_code: null,
      set_code: null,
      collector_number: null,
      lang: "en",
      face_content: null,
      watermark: null,
      footer_text: null,
      updated_at: "2026-12-02T10:00:00.000Z",
    }) as unknown as Card;

  it("an edit of a stored Room with no \"Room\" subtype never writes one", async () => {
    renderForm({ mode: "edit", card: storedRoom([]) });
    // (An edit opens on Identity; its Subtypes field is locked, offered only
    // while it holds words.)
    expect(subtypesInput()).toBeNull();
    await reach(() => document.querySelector<HTMLTextAreaElement>("[name='flavor_text']"), "flavor");
    await act(async () => {
      fireEvent.change(document.querySelector<HTMLTextAreaElement>("[name='flavor_text']")!, { target: { value: "Its dust remembers." } });
    });
    const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    await click(save());
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(JSON.stringify(actions.updateCardAction.mock.calls[0]![1])) as Record<string, unknown>;
    expect(payload).not.toHaveProperty("subtypes");
    expect(payload.flavor_text).toBe("Its dust remembers.");
  });

  it("a remix keeps the source's subtypes as they are", async () => {
    renderForm({ mode: "remix", card: storedRoom(["Room"]) });
    expect(await subtypes()).toBe("Room");
  });
});

describe("the subtype twin of the memory (createBorrowedWordSeeds)", () => {
  it("returns a kind's word once, when the card is no longer that kind", () => {
    const seeds = createBorrowedWordSeeds();
    expect(seeds.leaveSubtypes("creature")).toEqual([]);
    seeds.seedSubtype("Room");
    expect(seeds.leaveSubtypes("room")).toEqual([]);
    expect(seeds.subtypeWords()).toEqual(["Room"]);
    expect(seeds.leaveSubtypes("enchantment")).toEqual(["Room"]);
    expect(seeds.leaveSubtypes("enchantment")).toEqual([]);
  });

  it("forget clears both halves; the Types field's own forget leaves the subtypes; the Subtypes field's leaves the type words", () => {
    const seeds = createBorrowedWordSeeds();
    seeds.seed("Artifact");
    seeds.seedSubtype("Room");
    seeds.forgetTypeWords();
    expect(seeds.words()).toEqual([]);
    expect(seeds.subtypeWords()).toEqual(["Room"]);
    seeds.seed("Artifact");
    seeds.forgetSubtypes();
    expect(seeds.words()).toEqual(["Artifact"]);
    expect(seeds.subtypeWords()).toEqual([]);
    seeds.seedSubtype("Room");
    seeds.forget();
    expect(seeds.words()).toEqual([]);
    expect(seeds.subtypeWords()).toEqual([]);
  });

  it("the subtypes text helpers", () => {
    expect(kindSubtypeWord("room")).toBe("Room");
    expect(kindSubtypeWord("enchantment")).toBeNull();
    expect(withSubtypeWord("", "Room")).toBe("Room");
    expect(withSubtypeWord("Aura", "Room")).toBe("Aura, Room");
    expect(withSubtypeWord("room", "Room")).toBe("room");
    expect(withoutSubtypeWord("Aura, Room", "Room")).toBe("Aura");
    expect(withoutSubtypeWord("Room", "Room")).toBe("");
    expect(withoutSubtypeWord("Aura", "Room")).toBe("Aura");
    expect(subtypesHaveWord("Haunt,\nRoom", "Room")).toBe(true);
    expect(subtypesHaveWord("Roomy", "Room")).toBe(false);
  });
});
