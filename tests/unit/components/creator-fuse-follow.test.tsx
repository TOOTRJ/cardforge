// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// The fuse dress in the creator (TODO 4.7's fuse, owner Q1 + Q3 of #873 "as
// recommended"), through the REAL CardCreatorForm:
//   • Q1, the follow: a NEW split card moves onto the fuse dress once either
//     half's text holds a Fuse line, and back to split once none does — only
//     where the dress is verified in the card's colours (the first part's,
//     and the second part's while each part is in its own colour); a
//     Variations pick sticks; an edit and a remix never move; the AI (an
//     idea, a fill) never lands a card there.
//   • Q3, the note: on the dress alone, "The bar prints your card's Fuse
//     line." with Add Fuse while no half holds one (the canonical line
//     appended to the FIRST half's text, the focus handed on to the half's
//     rules box), and a sentence when the second half's Fuse line differs.
// The pure rules: tests/unit/creator/fuse-follow.test.ts. An import is never
// moved: creator-fuse-follow-import.test.tsx.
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
vi.mock("@/components/creator/scryfall-import-dialog", () => ({ ScryfallImportDialog: () => null, toastImportNotice: () => {} }));
// The AI dialogs need the AI: stand-ins that hand the form what the real
// ones would (an idea's patch; a fill run against a stubbed jobs API).
const ai = vi.hoisted(() => ({ idea: null as Record<string, unknown> | null, fill: {} as Record<string, unknown> }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: { want: string[] }) => void }) => (
    <button type="button" data-testid="run-fill" onClick={() => onGenerate({ want: ["rules_text"] })}>
      run fill
    </button>
  ),
}));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: ({ onApply }: { onApply: (patch: Record<string, unknown>) => void }) => (
    <button type="button" data-testid="apply-idea" onClick={() => onApply(ai.idea!)}>
      apply idea
    </button>
  ),
}));
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="card-preview" /> }));
// The cost picker as a plain box (its own tests hold the picker).
vi.mock("@/components/cards/mana-cost-picker", () => ({
  ManaCostPicker: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="cost" data-cost-stub value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { ADD_FUSE_LABEL, FUSE_BAR_NOTE } from "@/components/creator/fuse-bar-note";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import { FUSE_FOLLOW_SETTLE_MS, fuseFollowSaveRefusal, fuseFollowTarget, halvesHoldFuseLine } from "@/lib/creator/fuse-follow";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m"];
const combos = (template: string, keys: readonly string[] = EVERY_COLOUR) => keys.map((key) => frameComboKey(template as never, key));
/** The split frame (and the M15 frame a new card starts on) in every colour. */
const BASE = [...combos("m15"), ...combos("split")];
/** …and the fuse dress in every colour. */
const ALL_FUSE = [...BASE, ...combos("fuse")];

type FormProps = Parameters<typeof CardCreatorForm>[0];
function renderForm(props: Partial<FormProps> = {}) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={ALL_FUSE}
      {...props}
    />,
  );
}

/** A stored split card — Wear // Tear — on `template`. */
function storedSplit(template: "split" | "fuse", over: Record<string, unknown> = {}): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Wear",
    slug: "wear",
    game_system_id: GAME,
    cost: "{1}{R}",
    color_identity: ["red"],
    supertype: null,
    printed_types: null,
    card_type: "instant",
    subtypes: [],
    tags: ["test"],
    rarity: "uncommon",
    rules_text: "Destroy target artifact.",
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artist_credit: "Anya Vale",
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template, partColor: true },
    visibility: "private",
    back_face: { title: "Tear", card_type: "instant", cost: "{R}", subtypes: [], rules_text: "Destroy target enchantment.", color_identity: [] },
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-12-06T10:00:00.000Z",
    ...over,
  } as unknown as Card;
}

const jobs = { posted: [] as Record<string, unknown>[] };
beforeEach(() => {
  jobs.posted = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      if (url === "/api/ai/jobs") {
        jobs.posted.push(JSON.parse(init!.body!) as Record<string, unknown>);
        return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      }
      if (String(url).startsWith("/api/ai/jobs/job-1/step")) {
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill: ai.fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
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
/** The step in view (its rail entry is no "Go to" button). */
const currentStep = () =>
  screen.getByRole("navigation", { name: /card editor steps/i }).querySelector("[aria-current='step']")?.textContent ?? "";
async function goTo(step: string) {
  const button = screen.queryAllByTitle(`Go to ${step}`)[0];
  if (button) await click(button);
  else if (!currentStep().includes(step)) throw new Error(`no step ${step} (in view: ${currentStep()})`);
}
/** A chip of a named radio group. */
async function chip(group: string, label: RegExp) {
  const radiogroup = screen.getByRole("radiogroup", { name: group });
  const found = within(radiogroup)
    .getAllByRole("radio")
    .find((c) => label.test(c.textContent ?? ""));
  if (!found) throw new Error(`no ${group} chip ${label}: ${within(radiogroup).getAllByRole("radio").map((c) => JSON.stringify(c.textContent)).join(", ")}`);
  await click(found);
}
/** The half whose fields the steps show. */
const half = (name: "Left half" | "Right half") => click(screen.getByRole("tab", { name: new RegExp(`^${name}`) }));
/** A half's rules box, on the Text step. */
const rulesBox = (name: "rules_text" | "back_face.rules_text") => document.querySelector<HTMLElement>(`[data-field='${name}']`);
async function typeRules(name: "rules_text" | "back_face.rules_text", value: string) {
  await goTo("Text & stats");
  await half(name === "rules_text" ? "Left half" : "Right half");
  const box = rulesBox(name);
  if (!box) throw new Error(`no rules box ${name}`);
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
/** The second half's cost (its colour follows it — useSecondPartColorFollow). */
async function typeBackCost(value: string) {
  await goTo("Text & stats");
  await half("Right half");
  await act(async () => {
    fireEvent.change(screen.getByRole("textbox", { name: "cost" }), { target: { value } });
  });
}
async function variation(label: RegExp) {
  await goTo("Card");
  await chip("Frame variations", label);
}
async function saveAsDraft() {
  while (screen.queryByRole("button", { name: /^Next/ })) {
    await click(screen.getByRole("button", { name: /^Next/ }));
  }
  await click(screen.getByTestId("save-as-draft"));
  await act(async () => {
    fireEvent.submit(screen.getByTestId("save-as-draft").closest("form")!);
  });
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
  return JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0][0])) as {
    rules_text?: string;
    frame_style?: { template?: string; partColor?: boolean };
    back_face?: { rules_text?: string; color_identity?: string[] };
  };
}
const templateSaved = async () => (await saveAsDraft()).frame_style?.template;
async function sentUpdate() {
  await click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
  return JSON.parse(JSON.stringify(actions.updateCardAction.mock.calls[0][1])) as Record<string, unknown>;
}

/** A NEW split card, red, named. */
async function newSplit(props: Partial<FormProps> = {}, colour: RegExp = /^red/i) {
  renderForm(props);
  await chip("Card type", /^Split/);
  await chip("Color identity", colour);
  await goTo("Identity");
  await act(async () => {
    fireEvent.change(document.querySelector("[name='title']")!, { target: { value: "Wear" } });
  });
}

const WEAR = `Destroy target artifact.\n${FUSE_LINE_TEXT}`;
const TEAR = `Destroy target enchantment.\n${FUSE_LINE_TEXT}`;

describe("Q1: a NEW split card follows its Fuse line onto the fuse dress", () => {
  it("a Fuse line typed in the first half: the fuse dress", async () => {
    await newSplit();
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("fuse");
  });

  it("a Fuse line in the second half alone: the fuse dress", async () => {
    await newSplit();
    await typeRules("rules_text", "Destroy target artifact.");
    await typeRules("back_face.rules_text", TEAR);
    expect(await templateSaved()).toBe("fuse");
  });

  it("the keyword alone is a Fuse line too", async () => {
    await newSplit();
    await typeRules("rules_text", "Destroy target artifact.\nFuse");
    expect(await templateSaved()).toBe("fuse");
  });

  it("every Fuse line gone: back to split", async () => {
    await newSplit();
    await typeRules("rules_text", WEAR);
    await typeRules("back_face.rules_text", TEAR);
    await typeRules("rules_text", "Destroy target artifact.");
    // (One half still holds one: the dress stays.)
    await typeRules("back_face.rules_text", "Destroy target enchantment.");
    expect(await templateSaved()).toBe("split");
  });

  it("…and one left in a half keeps it on the dress", async () => {
    await newSplit();
    await typeRules("rules_text", WEAR);
    await typeRules("back_face.rules_text", TEAR);
    await typeRules("rules_text", "Destroy target artifact.");
    expect(await templateSaved()).toBe("fuse");
  });

  it("a fuse word inside a sentence is no Fuse line: split", async () => {
    await newSplit();
    await typeRules("rules_text", "Fuse target artifact with target enchantment.");
    expect(await templateSaved()).toBe("split");
  });

  it("never where the dress isn't verified in the card's colour", async () => {
    await newSplit({ verifiedFrameKeys: [...BASE, ...combos("fuse", ["w", "u"])] });
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("split");
  });

  it("…nor where nothing of the dress is verified (until the owner's tick nothing changes)", async () => {
    await newSplit({ verifiedFrameKeys: BASE });
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("split");
  });

  it("the second part in its own colour: both halves' colours verified on the dress, or the card stays", async () => {
    // Wear {1}{R} // Tear {W}: the right half prints white (its cost).
    await newSplit({ verifiedFrameKeys: [...BASE, ...combos("fuse", ["r"])] });
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    const payload = await saveAsDraft();
    expect(payload.back_face?.color_identity).toEqual(["white"]);
    expect(payload.frame_style?.template).toBe("split");
  });

  it("…and with white verified too, onto the dress, the white half kept", async () => {
    await newSplit({ verifiedFrameKeys: [...BASE, ...combos("fuse", ["r", "w"])] });
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("fuse");
    expect(payload.back_face?.color_identity).toEqual(["white"]);
  });

  it("a one-colour card's second half in its colour: the card's colour alone (fuse/r)", async () => {
    await newSplit({ verifiedFrameKeys: [...BASE, ...combos("fuse", ["r"])] });
    await typeBackCost("{2}{R}");
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("fuse");
  });

  it("back to split only where split saves in the card's colours too", async () => {
    // Split verified in white alone, the dress in white and red: a white
    // card follows onto the dress, is made red there (the colour tiles offer
    // the dress's colours), and stays on the dress when its Fuse line goes —
    // split would be refused in red.
    await newSplit({ verifiedFrameKeys: [...combos("m15"), ...combos("split", ["w"]), ...combos("fuse", ["w", "r"])] }, /^white/i);
    await typeRules("rules_text", WEAR);
    await goTo("Card");
    await chip("Color identity", /^red/i);
    await typeRules("rules_text", "Destroy target artifact.");
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("fuse");
  });

  it("(control) …and in white, where split saves, back to split", async () => {
    await newSplit({ verifiedFrameKeys: [...combos("m15"), ...combos("split", ["w"]), ...combos("fuse", ["w", "r"])] }, /^white/i);
    await typeRules("rules_text", WEAR);
    await typeRules("rules_text", "Destroy target artifact.");
    expect(await templateSaved()).toBe("split");
  });
});

// The c877 probes' sequences (M1 / L1 / L2 of #877's independent check).
describe("Q1: the same card lands on the same frame whatever order it was typed in (M1)", () => {
  const FUSE_R_ONLY = [...BASE, ...combos("fuse", ["r"])];
  /** Where ONE evaluation of the saved card puts it (fuseFollowTarget on
   *  the final state, its second part's colour still the cost's). */
  const singleEvaluation = (payload: Awaited<ReturnType<typeof saveAsDraft>> & Record<string, unknown>, verified: readonly string[], published: readonly string[] = verified) =>
    fuseFollowTarget(
      {
        kind: "split",
        template: "split",
        holdsFuseLine: halvesHoldFuseLine(payload.rules_text, payload.back_face?.rules_text),
        card: {
          cardType: payload.card_type as string,
          supertype: (payload.supertype as string | null) ?? null,
          subtypes: [],
          title: payload.title as string,
          rulesText: payload.rules_text,
          colorIdentity: payload.color_identity as never,
          frameStyle: payload.frame_style as never,
        },
        secondPart: { colors: (payload.back_face?.color_identity ?? []) as never, cost: (payload.back_face as { cost?: string } | undefined)?.cost, followsCost: true },
      },
      { pickable: new Set(verified), published: new Set(published) },
    );

  it("P1: the Fuse line FIRST, then the right half's {W} (fuse/r alone): back to split, the white half kept", async () => {
    await newSplit({ verifiedFrameKeys: FUSE_R_ONLY });
    await typeRules("rules_text", WEAR);
    await typeBackCost("{W}");
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.back_face?.color_identity).toEqual(["white"]);
    expect(payload.frame_style?.template).toBe(singleEvaluation(payload as never, FUSE_R_ONLY));
  });

  it("P1b: {W} first, then the line: the same — split, white", async () => {
    await newSplit({ verifiedFrameKeys: FUSE_R_ONLY });
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.back_face?.color_identity).toEqual(["white"]);
    expect(payload.frame_style?.template).toBe(singleEvaluation(payload as never, FUSE_R_ONLY));
  });

  it("P2: {W}, the line, then the cost changed to {R}: onto the dress (never stuck on split)", async () => {
    await newSplit({ verifiedFrameKeys: FUSE_R_ONLY });
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    await typeBackCost("{R}");
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("fuse");
    expect(payload.back_face?.color_identity).toEqual(["red"]);
    expect(payload.frame_style?.template).toBe(singleEvaluation(payload as never, FUSE_R_ONLY));
  });

  it("P2b: the line typed before the colour, a colour the dress is verified in picked after: onto the dress", async () => {
    const verified = [...BASE, ...combos("fuse", ["u"])];
    await newSplit({ verifiedFrameKeys: verified });
    await typeRules("rules_text", WEAR);
    await goTo("Card");
    await chip("Color identity", /^blue/i);
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("fuse");
    expect(payload.frame_style?.template).toBe(singleEvaluation(payload as never, verified));
  });

  // The re-check's order matrix, through the form: every order of three
  // edits on two tick lists ends where ONE evaluation of the saved card says
  // (a colour the frame in view isn't verified in is not offered — the
  // saved card is what the order made; the frame is its single answer).
  const ORDERS = [
    ["line", "costW", "white"],
    ["line", "white", "costW"],
    ["costW", "line", "white"],
    ["costW", "white", "line"],
    ["white", "line", "costW"],
    ["white", "costW", "line"],
  ];
  it.each(
    [
      ["fuse/r", [...BASE, ...combos("fuse", ["r"])]],
      ["fuse/r + fuse/w", [...BASE, ...combos("fuse", ["r", "w"])]],
    ].flatMap(([name, verified]) => ORDERS.map((order) => [name as string, order.join(" > "), verified as string[]] as const)),
  )("the order matrix — %s: %s", { timeout: 60_000 }, async (_name, order, verified) => {
    await newSplit({ verifiedFrameKeys: verified });
    for (const edit of order.split(" > ")) {
      if (edit === "line") await typeRules("rules_text", WEAR);
      else if (edit === "costW") await typeBackCost("{W}");
      else {
        await goTo("Card");
        const radiogroup = screen.getByRole("radiogroup", { name: "Color identity" });
        const white = within(radiogroup).getAllByRole("radio").find((c) => /^white/i.test(c.textContent ?? ""))!;
        if (white.getAttribute("aria-disabled") !== "true") await click(white);
      }
    }
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe(singleEvaluation(payload as never, verified));
  });

  it("the part-colour switch is an input too: off, the red card wears the dress with its {W} half in red; on again, back to split", async () => {
    await newSplit({ verifiedFrameKeys: FUSE_R_ONLY });
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    // (The switch is on the second part's Identity tab.)
    const partColour = async () => {
      await goTo("Identity");
      await half("Right half");
      return screen.getByRole("switch", { name: /each part in its own colour/i });
    };
    await click(await partColour());
    await goTo("Text & stats");
    expect(screen.queryByTestId("fuse-bar-note")).not.toBeNull();
    await click(await partColour());
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.frame_style?.template).toBe(singleEvaluation(payload as never, FUSE_R_ONLY));
  });
});

describe("Q1: an admin's frame preview never moves a card onto a save the server refuses (L1)", () => {
  const published = [...BASE, ...combos("fuse", ["r"])];
  const pickable = [...published, ...combos("fuse", ["w", "u", "b", "g", "c", "m"])];
  const preview = { verifiedFrameKeys: pickable, framePreview: { param: "fuse", publishedKeys: published, walkthrough: null } as never };

  it("P5: Wear // Tear's white half previewed only, fuse/r published: the card stays on split", async () => {
    await newSplit(preview);
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    const payload = await saveAsDraft();
    expect(payload.frame_style?.template).toBe("split");
    expect(payload.back_face?.color_identity).toEqual(["white"]);
  });

  it("(control) a red // red card: the dress, its combo published", async () => {
    await newSplit(preview);
    await typeBackCost("{R}");
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("fuse");
  });

  it("(control) a combo only previewed saves as a flagged frame preview, which the server doesn't gate: a blue card with a {W} half follows", async () => {
    await newSplit(preview, /^blue/i);
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    const payload = (await saveAsDraft()) as Record<string, unknown> & { frame_style?: { template?: string } };
    expect(payload.frame_style?.template).toBe("fuse");
    expect(payload.frame_preview).toBe(true);
  });

  it("(control) nothing of the dress published (dev before its tick): every save there is a preview — a red // white card follows", async () => {
    await newSplit({
      verifiedFrameKeys: [...BASE, ...combos("fuse")],
      framePreview: { param: "fuse", publishedKeys: BASE, walkthrough: null } as never,
    });
    await typeBackCost("{W}");
    await typeRules("rules_text", WEAR);
    const payload = (await saveAsDraft()) as Record<string, unknown> & { frame_style?: { template?: string } };
    expect(payload.frame_style?.template).toBe("fuse");
    expect(payload.frame_preview).toBe(true);
  });
});

describe("Q1: in an admin's frame preview the inputs before an edit are judged with their own preview flag (the second re-check's PREV)", () => {
  // Everything published but the dress in blue and white; the admin
  // previews the dress.
  const PUBLISHED = [...BASE, ...combos("fuse", ["r", "b", "g", "c", "m"])];
  const PICKABLE = [...BASE, ...combos("fuse")];
  const preview = { verifiedFrameKeys: PICKABLE, framePreview: { param: "fuse", publishedKeys: PUBLISHED, walkthrough: null } as never };
  const EDITS: Record<string, () => Promise<void>> = {
    costW: () => typeBackCost("{W}"),
    line: () => typeRules("rules_text", WEAR),
    red: async () => {
      await goTo("Card");
      await chip("Color identity", /^red/i);
    },
  };
  it.each(["costW > line > red", "line > costW > red", "costW > red > line", "red > costW > line"])(
    "a blue card, then %s: split — never a red card with a white half on the dress without the preview flag",
    { timeout: 60_000 },
    async (order) => {
      await newSplit(preview, /^blue/i);
      for (const edit of order.split(" > ")) await EDITS[edit]!();
      const payload = (await saveAsDraft()) as Awaited<ReturnType<typeof saveAsDraft>> & Record<string, unknown>;
      expect(payload.frame_style?.template).toBe("split");
      expect(payload.back_face?.color_identity).toEqual(["white"]);
      // What the action would do with it: no preview flag (split/r is
      // published), and the published set saves it.
      expect(payload.frame_preview ?? null).toBeNull();
      expect(
        fuseFollowSaveRefusal(
          payload.frame_style!.template as never,
          {
            cardType: "instant",
            supertype: null,
            subtypes: [],
            title: "Wear",
            rulesText: payload.rules_text,
            colorIdentity: payload.color_identity as never,
            frameStyle: payload.frame_style as never,
            backColors: payload.back_face?.color_identity as never,
          },
          new Set(PUBLISHED),
        ),
      ).toBeNull();
    },
  );
});

describe("Q1: the line typed key by key never flips the frame under the caret (L2)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const onDress = () => (screen.queryByTestId("fuse-bar-note") ? "fuse" : "split");

  async function typeKeyByKey(prefix: string) {
    await goTo("Text & stats");
    await half("Left half");
    const seen: string[] = [];
    for (let i = 1; i <= FUSE_LINE_TEXT.length; i += 1) {
      const box = rulesBox("rules_text")!;
      await act(async () => {
        box.textContent = prefix + FUSE_LINE_TEXT.slice(0, i);
        fireEvent.input(box);
      });
      // A keystroke's worth of time.
      await act(async () => {
        vi.advanceTimersByTime(120);
      });
      seen.push(onDress());
    }
    return seen;
  }

  it("the follow waits FUSE_FOLLOW_SETTLE_MS after the last keystroke: no flip while typing, then once onto the dress", async () => {
    await newSplit();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen = await typeKeyByKey("Destroy target artifact.\n");
    expect(new Set(seen)).toEqual(new Set(["split"]));
    await act(async () => {
      vi.advanceTimersByTime(FUSE_FOLLOW_SETTLE_MS - 121);
    });
    expect(onDress()).toBe("split");
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(onDress()).toBe("fuse");
    vi.useRealTimers();
    expect(await templateSaved()).toBe("fuse");
  });

  it("leaving the box acts at once", async () => {
    await newSplit();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await typeKeyByKey("");
    expect(onDress()).toBe("split");
    await act(async () => {
      fireEvent.blur(rulesBox("rules_text")!);
    });
    expect(onDress()).toBe("fuse");
  });

  it("E1: \"Fuse\", a pause (onto the dress), then the reminder at a keystroke every 120 ms: no flip while typing — every key restarts the wait", async () => {
    await newSplit();
    await goTo("Text & stats");
    await half("Left half");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen: string[] = [];
    for (let i = 1; i <= FUSE_LINE_TEXT.length; i += 1) {
      const prefix = FUSE_LINE_TEXT.slice(0, i);
      const box = rulesBox("rules_text")!;
      await act(async () => {
        box.textContent = "Destroy target artifact.\n" + prefix;
        fireEvent.input(box);
      });
      await act(async () => {
        vi.advanceTimersByTime(prefix === "Fuse" ? 500 : 120);
      });
      seen.push(onDress());
    }
    // "F", "Fu", "Fus" on split; the pause after "Fuse" settles onto the
    // dress; nothing flips from there.
    expect(seen.slice(0, 3)).toEqual(["split", "split", "split"]);
    expect(new Set(seen.slice(3))).toEqual(new Set(["fuse"]));
    await act(async () => {
      vi.advanceTimersByTime(FUSE_FOLLOW_SETTLE_MS);
    });
    expect(onDress()).toBe("fuse");
  });

  it("E1c: on the dress with the keyword alone, the reminder appended a key at a time: no flip", async () => {
    await newSplit();
    await typeRules("rules_text", "Destroy target artifact.\nFuse");
    expect(onDress()).toBe("fuse");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seen: string[] = [];
    const rest = FUSE_LINE_TEXT.slice("Fuse".length);
    for (let i = 1; i <= rest.length; i += 1) {
      const box = rulesBox("rules_text")!;
      await act(async () => {
        box.textContent = "Destroy target artifact.\nFuse" + rest.slice(0, i);
        fireEvent.input(box);
      });
      await act(async () => {
        vi.advanceTimersByTime(120);
      });
      seen.push(onDress());
    }
    expect(new Set(seen)).toEqual(new Set(["fuse"]));
    await act(async () => {
      vi.advanceTimersByTime(FUSE_FOLLOW_SETTLE_MS);
    });
    expect(onDress()).toBe("fuse");
  });

  it("a pause on a half-typed line is the maker's: \"Fuse (\" left alone for the wait goes back to split", async () => {
    await newSplit();
    await typeRules("rules_text", "Destroy target artifact.\nFuse");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const box = rulesBox("rules_text")!;
    await act(async () => {
      box.textContent = "Destroy target artifact.\nFuse (";
      fireEvent.input(box);
    });
    await act(async () => {
      vi.advanceTimersByTime(FUSE_FOLLOW_SETTLE_MS - 1);
    });
    expect(onDress()).toBe("fuse");
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(onDress()).toBe("split");
  });

  it("unmounted while it waits: nothing runs after", async () => {
    await newSplit();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await typeKeyByKey("");
    // The follow is waiting (its timer, and no other, is pending)…
    expect(vi.getTimerCount()).toBe(1);
    cleanup();
    // …and the form going clears it.
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      vi.advanceTimersByTime(FUSE_FOLLOW_SETTLE_MS * 2);
    });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("Q1: a Variations pick sticks", () => {
  it("Standard (the split frame) picked under Variations, then a Fuse line typed: split", async () => {
    await newSplit();
    await variation(/^Standard/);
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("split");
  });

  it("the follow's dress, then Standard picked: the line going and coming back leaves it on split", async () => {
    await newSplit();
    await typeRules("rules_text", WEAR);
    await variation(/^Standard/);
    await typeRules("rules_text", "Destroy target artifact.");
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("split");
  });

  it("Fuse picked under Variations with no Fuse line: it stays when a line comes and goes", async () => {
    await newSplit();
    await variation(/^Fuse/);
    await typeRules("rules_text", WEAR);
    await typeRules("rules_text", "Destroy target artifact.");
    expect(await templateSaved()).toBe("fuse");
  });

  it("Start over: the pick goes with the card", async () => {
    await newSplit();
    await variation(/^Standard/);
    await click(screen.getByRole("button", { name: /start over/i }));
    const confirm = await screen.findByRole("button", { name: /^start over$/i, hidden: false }).catch(() => null);
    if (confirm) await click(confirm);
    await chip("Card type", /^Split/);
    await chip("Color identity", /^red/i);
    await goTo("Identity");
    await act(async () => {
      fireEvent.change(document.querySelector("[name='title']")!, { target: { value: "Wear" } });
    });
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("fuse");
  });
});

describe("Q1: an edit and a remix never move a card", () => {
  it("an edit of a stored split card that gains a Fuse line sends no frame", async () => {
    renderForm({ mode: "edit", card: storedSplit("split") });
    await goTo("Text & stats");
    await typeRules("rules_text", WEAR);
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(WEAR);
    expect(sent).not.toHaveProperty("frame_style");
  });

  it("an edit of a stored fuse card whose Fuse lines go sends no frame", async () => {
    renderForm({ mode: "edit", card: storedSplit("fuse", { rules_text: WEAR }) });
    await typeRules("rules_text", "Destroy target artifact.");
    const sent = await sentUpdate();
    expect(sent).not.toHaveProperty("frame_style");
  });

  it("a remix of a split card keeps split when a Fuse line is typed", async () => {
    renderForm({ mode: "remix", card: storedSplit("split") });
    await goTo("Identity");
    await act(async () => {
      fireEvent.change(document.querySelector("[name='title']")!, { target: { value: "Wear, Again" } });
    });
    await typeRules("rules_text", WEAR);
    await click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    expect(actions.createCardAction.mock.calls[0][0].frame_style.template).toBe("split");
  });

  it("a remix of a fuse card keeps the dress when its Fuse line goes", async () => {
    renderForm({ mode: "remix", card: storedSplit("fuse", { rules_text: WEAR }) });
    await goTo("Identity");
    await act(async () => {
      fireEvent.change(document.querySelector("[name='title']")!, { target: { value: "Wear, Again" } });
    });
    await typeRules("rules_text", "Destroy target artifact.");
    await click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    expect(actions.createCardAction.mock.calls[0][0].frame_style.template).toBe("fuse");
  });
});

describe("Q1: the AI never lands a card on the dress", () => {
  it("an idea whose rules text holds a Fuse line leaves a new split card on split", async () => {
    await newSplit();
    ai.idea = { rules_text: WEAR };
    await click(screen.getByTestId("apply-idea"));
    const payload = await saveAsDraft();
    expect(payload.rules_text).toBe(WEAR);
    expect(payload.frame_style?.template).toBe("split");
  });

  it("an AI fill that writes a Fuse line leaves it on split too", async () => {
    await newSplit();
    await goTo("Text & stats");
    ai.fill = { rules_text: WEAR };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(jobs.posted).toHaveLength(1);
    const payload = await saveAsDraft();
    expect(payload.rules_text).toBe(WEAR);
    expect(payload.frame_style?.template).toBe("split");
  });

  it("E7: an idea's Fuse line on split stays there when the maker then changes the second half's cost (N1)", async () => {
    await newSplit();
    ai.idea = { rules_text: WEAR };
    await click(screen.getByTestId("apply-idea"));
    await typeBackCost("{R}");
    expect(await templateSaved()).toBe("split");
  });

  it("…the idea's line taken off and typed again is a round trip: nothing moves (N1)", async () => {
    await newSplit();
    ai.idea = { rules_text: WEAR };
    await click(screen.getByTestId("apply-idea"));
    await typeRules("rules_text", "Destroy target artifact.");
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("split");
  });

  /** The kind to `away` and back to Split (the right half removed, then
   *  restored). */
  async function kindAwayAndBack(away: RegExp) {
    await goTo("Card");
    await chip("Card type", away);
    const remove = screen.queryByRole("button", { name: /^Remove the right half/ });
    if (remove) await click(remove);
    await chip("Card type", /^Split/);
  }

  it.each([/^Instant/, /^Aftermath/])("IDEAKRT: an idea's Fuse line on split, the kind to %s and back: still split (a round trip)", async (away) => {
    await newSplit();
    ai.idea = { rules_text: WEAR };
    await click(screen.getByTestId("apply-idea"));
    await kindAwayAndBack(away);
    expect(await templateSaved()).toBe("split");
  });

  it("FILLKRT: an AI fill's Fuse line on split, the kind to Instant and back: still split", async () => {
    await newSplit();
    await goTo("Text & stats");
    ai.fill = { rules_text: WEAR };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await kindAwayAndBack(/^Instant/);
    expect(await templateSaved()).toBe("split");
  });

  it("…and once the maker's own edits change the answer, the card follows again (the token text box's rule)", async () => {
    await newSplit();
    ai.idea = { rules_text: WEAR };
    await click(screen.getByTestId("apply-idea"));
    // The line off: the follow's answer is split, the frame it wears.
    await typeRules("rules_text", "Destroy target artifact.");
    await goTo("Card");
    await chip("Color identity", /^white/i);
    // A white card with a Fuse line: the dress, the maker's own answer.
    await typeRules("rules_text", WEAR);
    expect(await templateSaved()).toBe("fuse");
  });
});

describe("Q3: the dress's note on the Text step", () => {
  const note = () => screen.queryByTestId("fuse-bar-note");
  const addFuse = () => screen.queryByRole("button", { name: ADD_FUSE_LABEL });

  it("nowhere off the dress: a split card's halves, a one-faced card", async () => {
    renderForm();
    await goTo("Text & stats");
    expect(note()).toBeNull();
    await goTo("Card");
    await chip("Card type", /^Split/);
    await goTo("Text & stats");
    await half("Left half");
    expect(note()).toBeNull();
    await half("Right half");
    expect(note()).toBeNull();
    // Split prints the line in both boxes: still nothing to say.
    await typeRules("rules_text", WEAR);
    await variation(/^Standard/);
    await goTo("Text & stats");
    expect(note()).toBeNull();
  });

  it("on the dress with no Fuse line: the note and Add Fuse, on either half's tab — never a live region", async () => {
    await newSplit();
    await variation(/^Fuse/);
    await goTo("Text & stats");
    for (const name of ["Left half", "Right half"] as const) {
      await half(name);
      const shown = note();
      expect(shown, name).not.toBeNull();
      expect(shown!.textContent).toContain(FUSE_BAR_NOTE);
      expect(shown!.getAttribute("role")).toBeNull();
      expect(shown!.getAttribute("aria-live")).toBeNull();
      expect(shown!.querySelector("[role='status'], [role='alert'], [aria-live]")).toBeNull();
      expect(shown!.closest("label")).toBeNull();
      const button = addFuse()!;
      expect(button.getAttribute("type")).toBe("button");
      // Its description says where the line goes.
      const described = document.getElementById(button.getAttribute("aria-describedby")!);
      expect(described?.textContent).toBe(`Adds “${FUSE_LINE_TEXT}” to the left half’s rules text.`);
    }
  });

  it("Add Fuse appends the canonical line to the FIRST half's text, an ordinary edit; the button goes and the focus moves to the half's rules box", async () => {
    await newSplit();
    await variation(/^Fuse/);
    await typeRules("rules_text", "Destroy target artifact.");
    const button = addFuse()!;
    button.focus();
    expect(document.activeElement).toBe(button);
    await click(button);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(addFuse()).toBeNull();
    expect(note()!.textContent).toBe(FUSE_BAR_NOTE);
    expect(rulesBox("rules_text")!.textContent).toBe(`Destroy target artifact.${FUSE_LINE_TEXT}`);
    expect(document.activeElement).toBe(rulesBox("rules_text"));
    const payload = await saveAsDraft();
    expect(payload.rules_text).toBe(WEAR);
    expect(payload.frame_style?.template).toBe("fuse");
  });

  it("…from the second half's tab too: the line goes to the first half, the focus to the box on screen", async () => {
    await newSplit();
    await variation(/^Fuse/);
    await typeRules("back_face.rules_text", "Destroy target enchantment.");
    const button = addFuse()!;
    button.focus();
    await click(button);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(addFuse()).toBeNull();
    expect(document.activeElement).toBe(rulesBox("back_face.rules_text"));
    const payload = await saveAsDraft();
    expect(payload.rules_text).toBe(FUSE_LINE_TEXT);
    expect(payload.back_face?.rules_text).toBe("Destroy target enchantment.");
  });

  it("a mouse press elsewhere keeps its focus: the hand-on is for a focus that went with the button", async () => {
    await newSplit();
    await variation(/^Fuse/);
    await goTo("Text & stats");
    const title = screen.getAllByTitle("Go to Card")[0] as HTMLElement;
    title.focus();
    await click(addFuse()!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(document.activeElement).toBe(title);
  });

  it("the second half's different Fuse line: one more sentence; the same line: none", async () => {
    await newSplit();
    await typeRules("rules_text", "Destroy target artifact.\nFuse");
    await typeRules("back_face.rules_text", TEAR);
    expect(note()!.textContent).toBe(`${FUSE_BAR_NOTE} The right half’s different Fuse line isn’t drawn: the bar prints the left half’s.`);
    expect(addFuse()).toBeNull();
    await typeRules("rules_text", WEAR);
    expect(note()!.textContent).toBe(FUSE_BAR_NOTE);
    // A SECOND, different line in the bar's own half: not drawn either.
    await typeRules("rules_text", `${WEAR}\nFuse`);
    expect(note()!.textContent).toBe(`${FUSE_BAR_NOTE} The left half’s different Fuse line isn’t drawn: the bar prints the left half’s first.`);
    // …and the second half's second line when the first half has none.
    await typeRules("rules_text", "Destroy target artifact.");
    await typeRules("back_face.rules_text", `${TEAR}\nFuse`);
    expect(note()!.textContent).toBe(`${FUSE_BAR_NOTE} The right half’s different Fuse line isn’t drawn: the bar prints the right half’s first.`);
  });

  it("on an edit of a stored fuse card too, Add Fuse is an ordinary edit of the first half alone", async () => {
    renderForm({ mode: "edit", card: storedSplit("fuse") });
    await goTo("Text & stats");
    await click(addFuse()!);
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(WEAR);
    expect(sent).not.toHaveProperty("frame_style");
  });
});
