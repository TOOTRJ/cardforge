// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 6.3b — a double-faced back's OWN nickname in the creator: a Nickname
// field on the Back face tab (the back's twin of the front's, folded away
// until it holds a value), saved as `back_face.nickname` only when it holds
// one — a card that never had one sends main's payload (the pinned scenarios
// of creator-face-tabs-payload.test.tsx, unchanged) — and round-tripped by
// an edit, which stores the back whole. The harness is that file's.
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
vi.mock("@/lib/frames/frame-request-actions", () => ({
  recordFrameRequestAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: () => null,
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
// The ideas dialog needs the AI: a stand-in with ONE button that hands the
// form an idea through the same `onApply` the real one calls.
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: { title: string }) => void }) => (
    <button type="button" data-testid="idea-apply" onClick={() => props.onApply({ title: "Gloomwood Stalker" })}>
      apply idea
    </button>
  ),
}));
// The uploader needs a browser and a bucket: a stand-in with ONE button per
// art field that hands the form a fixed picture and a hand-set position,
// through the same `onArtChange` the real one calls.
vi.mock("@/components/creator/art-uploader", () => ({
  ArtUploader: (props: {
    fieldAnchor?: string;
    onArtChange: (next: { artUrl: string | null; artPosition: { focalX: number; focalY: number; scale: number } }) => void;
  }) => (
    <button
      type="button"
      data-field-anchor={props.fieldAnchor}
      data-art-stub={props.fieldAnchor}
      onClick={() =>
        props.onArtChange(
          props.fieldAnchor === "art_url"
            ? { artUrl: "https://example.com/front.png", artPosition: { focalX: 0.31, focalY: 0.62, scale: 1.4 } }
            : { artUrl: "https://example.com/back.png", artPosition: { focalX: 0.7, focalY: 0.25, scale: 1.15 } },
        )
      }
    >
      set art
    </button>
  ),
}));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: Record<string, unknown>) => (
    <div
      data-testid="card-preview"
      data-props={JSON.stringify(props, (key, value) =>
        // The face shown and the turn controls are the creator's chrome —
        // everything else is the card.
        typeof value === "function" || ["face", "flipOnClick", "hideFlipControl"].includes(key) ? undefined : value,
      )}
    />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { nicknameHelper } from "@/components/creator/panels/identity-panel";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m"];
const VERIFIED = [
  "m15",
  "m15artifact",
  "m15land",
  "m15dfcfront",
  "m15dfcback",
  "m15dfcbackleft",
  "m15dfclandfront",
  "m15dfclandback",
  "m15mdfcfront",
  "m15mdfcback",
  "m15mdfclandfront",
  "m15mdfclandback",
  "m15borderlessdfcfront",
  "m15borderlessdfcback",
  "m15borderlessmdfcfront",
  "m15borderlessmdfcback",
  "split",
  "aftermath",
  "adventure",
  "flip",
].flatMap((template) => EVERY_COLOUR.map((key) => frameComboKey(template, key)));

type FormProps = Parameters<typeof CardCreatorForm>[0];
function renderForm(props: Partial<FormProps> = {}) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={VERIFIED}
      {...props}
    />,
  );
}

function storedCard(): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Dusk Ferryman",
    slug: "dusk-ferryman",
    game_system_id: GAME,
    cost: "{1}{U}",
    color_identity: ["blue"],
    supertype: "Legendary",
    printed_types: "Legendary Creature",
    card_type: "creature",
    subtypes: ["Human", "Rogue"],
    tags: ["test"],
    rarity: "rare",
    rules_text: "Vigilance\nWhen Dusk Ferryman dies, transform it.",
    flavor_text: "“One coin. Both ways.”",
    power: "2",
    toughness: "3",
    loyalty: null,
    defense: null,
    artist_credit: "Anya Vale",
    art_url: "https://example.com/front.png",
    art_position: { focalX: 0.31, focalY: 0.62, scale: 1.4 },
    frame_style: { finish: "regular", template: "m15dfcfront", dfcIcon: "sunmoon", collector: "2023", crown: true },
    visibility: "private",
    back_face: {
      title: "Ferryman of the Drowned",
      card_type: "creature",
      supertype: "Legendary",
      printed_types: "Legendary Creature",
      subtypes: ["Spirit", "Horror"],
      rules_text: "Flying\n{T}: Each opponent mills two cards.",
      flavor_text: "The river keeps what it is paid.",
      power: "4",
      toughness: "4",
      artist_credit: "Bo Marsh",
      art_url: "https://example.com/back.png",
      art_position: { focalX: 0.7, focalY: 0.25, scale: 1.15 },
      frame_style: { template: "m15dfcbackleft" },
      color_identity: ["green"],
    },
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: "mid",
    set_code: "MID",
    collector_number: "44",
    lang: "en",
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-10-02T10:00:00.000Z",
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
async function goTo(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  if (button) await click(button);
}
/** Find something wherever the creator puts it: on the step that is open,
 *  else step by step — and, where a step has the face switch, tab by tab. */
async function reach<T extends Element>(find: () => T | null, what: string): Promise<T> {
  const tryTabs = async () => {
    if (find()) return true;
    const tabs = screen.queryAllByRole("tab").filter((tab) => tab.getAttribute("aria-disabled") !== "true");
    for (const tab of tabs) {
      await click(tab);
      if (find()) return true;
    }
    return false;
  };
  if (await tryTabs()) return find()!;
  for (const step of [/^card/i, /^identity/i, /^text/i, /^publish/i]) {
    await goTo(step);
    if (await tryTabs()) return find()!;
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
async function chip(group: string, label: RegExp) {
  const el = await reach(() => {
    const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find(
      (g) => g.getAttribute("aria-label") === group,
    );
    return (
      (Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) =>
        label.test(c.textContent ?? ""),
      ) as HTMLElement | undefined) ?? null
    );
  }, `${group} ${label}`);
  await click(el);
}
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
async function save(action: "createCardAction" | "updateCardAction") {
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  await click(saveButton());
  await waitFor(() => expect(actions[action]).toHaveBeenCalledTimes(1));
  const call = actions[action].mock.calls[0];
  return JSON.parse(JSON.stringify(action === "createCardAction" ? call[0] : call[1])) as Record<string, unknown>;
}
const previewProps = () => JSON.parse(screen.getAllByTestId("card-preview")[0].dataset.props ?? "{}") as unknown;



/** A stored card on the BORDERLESS bodies (TODO 5.7), its plate on. */
function borderlessCard(backNickname: string | null): Card {
  const base = storedCard();
  const back = { ...(base.back_face as Record<string, unknown>) };
  delete back.color_identity;
  return {
    ...base,
    title: "Huntmaster of the Fells",
    nickname: "Colonel John Jameson",
    cost: "{2}{R}{G}",
    color_identity: ["red", "green"],
    supertype: null,
    printed_types: null,
    rules_text: "Whenever this creature transforms into ~, you gain 2 life.",
    frame_style: { finish: "regular", template: "m15borderlessdfcfront", nicknamePlate: true, collector: "off" },
    back_face: {
      ...back,
      title: "Ravager of the Fells",
      ...(backNickname ? { nickname: backNickname } : {}),
      supertype: "",
      printed_types: null,
      subtypes: ["Werewolf"],
      rules_text: "Trample\nWhenever this creature transforms into ~, it deals 2 damage to target opponent.",
      frame_style: { template: "m15borderlessdfcback" },
    },
  } as unknown as Card;
}

const backNicknameInput = () => document.querySelector<HTMLInputElement>("[name='back_face.nickname']");

describe("the back face's own Nickname field (TODO 6.3b)", () => {
  it("is on the Back face tab of a double-faced card, on the Identity step, folded while empty", async () => {
    renderForm();
    await chip("Card type", /^Transform/);
    const input = await reach(backNicknameInput, "back_face.nickname");
    expect(input.closest("details")?.open).toBe(false);
    expect(input.closest("details")?.querySelector("summary")?.textContent).toMatch(/More options — nickname/);
    // The Back face tab is the one selected.
    const tabs = screen.getByTestId("face-switch").querySelectorAll("[role='tab']");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
    // On the bordered bodies its helper says the back's frame prints none.
    expect(input.closest("details")?.textContent).toMatch(/back face's frame doesn't print a nickname/);
    expect(input.closest("details")?.textContent).not.toMatch(/searchable/i);
  });

  it("a new transform card saves the back's nickname as typed, trimmed — and its preview carries it", async () => {
    renderForm();
    await chip("Card type", /^Transform/);
    await chip("Color identity", /^green/i);
    await type("title", "Huntmaster of the Fells");
    await type("back_face.title", "Ravager of the Fells");
    await type("back_face.nickname", "  Man-Wolf ");
    const preview = previewProps() as { backFace?: { nickname?: string } };
    expect(preview.backFace?.nickname).toBe("  Man-Wolf ");
    await click(await reach(() => document.querySelector("[data-testid='save-as-draft']"), "save-as-draft"));
    const payload = await save("createCardAction");
    expect((payload.back_face as Record<string, unknown>).nickname).toBe("Man-Wolf");
    // The front's stays the front's: none was typed.
    expect(payload).not.toHaveProperty("nickname");
  });

  it("a new transform card with none sends no key", async () => {
    renderForm();
    await chip("Card type", /^Transform/);
    await chip("Color identity", /^green/i);
    await type("title", "Huntmaster of the Fells");
    await type("back_face.title", "Ravager of the Fells");
    await type("back_face.nickname", "   ");
    await click(await reach(() => document.querySelector("[data-testid='save-as-draft']"), "save-as-draft"));
    const payload = await save("createCardAction");
    expect(payload.back_face).not.toHaveProperty("nickname");
    expect(previewProps()).not.toHaveProperty("backFace.nickname");
  });

  it("an edit opens it as stored (the fold open) and an unrelated edit sends it back unchanged", async () => {
    renderForm({ mode: "edit", card: borderlessCard("Man-Wolf") });
    const input = await reach(backNicknameInput, "back_face.nickname");
    expect(input.value).toBe("Man-Wolf");
    expect(input.closest("details")?.open).toBe(true);
    // Its body prints it, the card's one switch on.
    expect(input.closest("details")?.textContent).toMatch(/prints in the back face's title bar/);
    expect(input.closest("details")?.querySelector("[data-anatomy='nicknamePlate'] [role='switch']")?.getAttribute("aria-checked")).toBe("true");
    await type("back_face.power", "5");
    const payload = await save("updateCardAction");
    const back = payload.back_face as Record<string, unknown>;
    expect(back.nickname).toBe("Man-Wolf");
    expect(back.power).toBe("5");
  });

  it("an edit that empties it sends the back without one (the column is stored whole)", async () => {
    renderForm({ mode: "edit", card: borderlessCard("Man-Wolf") });
    await type("back_face.nickname", "");
    const payload = await save("updateCardAction");
    expect(payload.back_face).not.toHaveProperty("nickname");
  });

  it("an edit of a card that never had one sends a back with no key", async () => {
    renderForm({ mode: "edit", card: borderlessCard(null) });
    await type("back_face.power", "5");
    const payload = await save("updateCardAction");
    expect(payload.back_face).not.toHaveProperty("nickname");
  });

  it("is never offered on a one-faced card (and a token pair's back is the token's alone: no field)", async () => {
    renderForm();
    await chip("Card type", /^Creature/);
    for (const step of [/^card/i, /^identity/i, /^text/i]) {
      await goTo(step);
      expect(backNicknameInput()).toBeNull();
    }
  });
});

describe("another card forgets the back's nickname, as it does the front's (TODO 6.3b)", () => {
  it("an idea that names a new card", async () => {
    renderForm();
    await chip("Card type", /^Transform/);
    await type("back_face.nickname", "Man-Wolf");
    await click(screen.getByTestId("idea-apply"));
    expect(backNicknameInput()?.value).toBe("");
  });

  it("a remix renamed by hand clears its parent's back nickname (on leaving the title), and the save sends none", async () => {
    renderForm({ mode: "remix", card: borderlessCard("Man-Wolf") });
    expect((await reach(backNicknameInput, "back_face.nickname")).value).toBe("Man-Wolf");
    await type("title", "Gloomwood Stalker");
    expect(backNicknameInput()?.value ?? "").toBe("");
    await type("back_face.title", "Gloomwood Ravager");
    const payload = await save("createCardAction");
    expect(payload.back_face).not.toHaveProperty("nickname");
  });

  it("a remix nobody renamed keeps its parent's back nickname, and saves it", async () => {
    renderForm({ mode: "remix", card: borderlessCard("Man-Wolf") });
    await type("back_face.power", "5");
    const payload = await save("createCardAction");
    expect((payload.back_face as Record<string, unknown>).nickname).toBe("Man-Wolf");
  });

  it("a plain edit's rename keeps it", async () => {
    renderForm({ mode: "edit", card: borderlessCard("Man-Wolf") });
    await type("title", "Huntmaster of the Thickets");
    const payload = await save("updateCardAction");
    expect((payload.back_face as Record<string, unknown>).nickname).toBe("Man-Wolf");
  });
});

describe("a back with NO body keeps no nickname (TODO 6.3b's check)", () => {
  it("the field's words say the save leaves it out, whatever the switch says", () => {
    for (const switchValue of [undefined, true, false]) {
      const words = nicknameHelper({ printed: false, plate: null, switchValue, named: true, face: "back", unbodied: true });
      expect(words).toMatch(/no frame of its own/);
      expect(words).toMatch(/left out when the card saves/);
      expect(words).not.toMatch(/shown on the card's page/);
    }
  });

  it("the front's words never change for it", () => {
    expect(nicknameHelper({ printed: false, plate: null, switchValue: undefined, named: true, unbodied: true })).toBe(
      nicknameHelper({ printed: false, plate: null, switchValue: undefined, named: true }),
    );
  });
});
