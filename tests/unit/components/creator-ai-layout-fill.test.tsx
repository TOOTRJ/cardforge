// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ColorIdentity, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { createCardSchema } from "@/lib/validation/card";
import { frameGateError, partColorGateError } from "@/lib/cards/frame-availability";
import { sagaReminder } from "@/lib/ai/layout-design";
import { withKeptPartColours } from "@/lib/ai/two-part-fill";
import { fitArtToWindow } from "@/lib/cards/art-fit";

// ---------------------------------------------------------------------------
// The AI dialog's sagas and two-part cards (PR 2), through the REAL
// CardCreatorForm: the fill the job hands back is poured into the creator's
// OWN paths — a saga's rules text into its chapter rows, a second part into
// `back_face.*`, the part-colour switch and the first half's colour into
// `frame_style` — and the creator's own save writes them exactly as it
// writes a card made by hand (face_content rows, back_face, partColor /
// firstPartColor, the WHOLE card's colour_identity).
//
// The dialog is a stand-in that asks for a kind; the jobs API is a stubbed
// fetch handing back the fill a step hands (tests/unit/ai/
// layout-fill-jobs.test.ts holds the job to it). No generation is run.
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
const confirm = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[] }));
vi.mock("@/components/billing/credit-confirm-provider", () => ({
  useCreditConfirm: () => async (options: Record<string, unknown>) => {
    confirm.calls.push(options);
    return true;
  },
}));
const actions = vi.hoisted(() => ({ createCardAction: vi.fn(), updateCardAction: vi.fn() }));
vi.mock("@/lib/cards/actions", () => actions);
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn() }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({ ScryfallImportDialog: () => null, toastImportNotice: () => {} }));
const EVERY_FIELD = ["card_type", "color_identity", "title", "cost", "rarity", "rules_text", "flavor_text", "stats", "art"];
const dialog = vi.hoisted(() => ({ kind: "saga", want: null as string[] | null, plain: false }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: Record<string, unknown>) => void }) => (
    <button
      type="button"
      data-testid="run-fill"
      onClick={() =>
        onGenerate({
          want: dialog.want ?? EVERY_FIELD,
          // `plain`: as the real dialog asks a fill with Card type unticked —
          // no kind and no frame (ai-fill-dialog.tsx handleGenerate).
          ...(dialog.plain && !(dialog.want ?? EVERY_FIELD).includes("card_type")
            ? {}
            : { design_kind: dialog.kind, frame: dialog.kind }),
        })
      }
    >
      run fill
    </button>
  ),
}));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="card-preview" /> }));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const VERIFIED = ["m15", "m15artifact", "m15land", "saga", "split", "aftermath", "adventure", "prepare", "flip"].flatMap((t) => COLOURS.map((k) => frameComboKey(t, k)));
const ART = `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png`;

const jobs = {
  posted: [] as Record<string, unknown>[],
  fill: {} as Record<string, unknown>,
  /** When set, the step's fill is computed from the request just posted
   *  (the server's own function over it) instead of `fill`. */
  answer: null as ((request: Record<string, unknown>) => Record<string, unknown>) | null,
};

beforeEach(() => {
  jobs.posted = [];
  confirm.calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      if (url === "/api/ai/jobs") {
        jobs.posted.push(JSON.parse(init!.body!) as Record<string, unknown>);
        return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      }
      if (String(url).startsWith("/api/ai/jobs/job-1/step")) {
        const fill = jobs.answer ? jobs.answer(jobs.posted.at(-1)!) : jobs.fill;
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "card-1", slug: "made" });
});
afterEach(() => {
  dialog.want = null;
  dialog.plain = false;
  jobs.answer = null;
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

/** Run the fill for `kind` on a new card and save it: what the creator's
 *  own save hands the server. */
async function fillAndSave(kind: string, fill: Record<string, unknown>, verified: string[] = VERIFIED, beforeFill?: () => Promise<void>) {
  dialog.kind = kind;
  jobs.fill = { art_url: ART, artist_credit: "Tester", deck_id: null, rarity: "uncommon", ...fill };
  render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={verified} />);
  if (beforeFill) await beforeFill();
  await click(screen.getByTestId("run-fill"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
  await waitFor(() => expect(save().disabled).toBe(false));
  await click(save());
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
  const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as Record<string, unknown>;
  // The server's own schema reads it as a valid create.
  expect(createCardSchema.safeParse(payload).success).toBe(true);
  return payload;
}

describe("a saga from the AI dialog", () => {
  it("its rules text becomes the chapter rows, and the save writes them as face_content", async () => {
    const rules = `${sagaReminder(3)}\nI — Draw a card.\nII, III — Create a 2/2 green Bear creature token.`;
    const sent = await fillAndSave("saga", {
      title: "The Long Thaw",
      cost: "{2}{G}",
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Saga"],
      color_identity: ["green"],
      rules_text: rules,
      flavor_text: null,
      power: null,
      toughness: null,
      frame_template: "saga",
    });
    expect(jobs.posted[0]).toMatchObject({ kind: "card_fill", design_kind: "saga" });
    // The one credit, said in the confirm.
    expect(confirm.calls[0]).toMatchObject({ cost: 1 });
    expect(sent).toMatchObject({
      title: "The Long Thaw",
      card_type: "enchantment",
      subtypes: ["Saga"],
      color_identity: ["green"],
      frame_style: expect.objectContaining({ template: "saga" }),
      face_content: {
        v: 1,
        saga: {
          intro: sagaReminder(3),
          chapters: [
            { numerals: [1], text: "Draw a card." },
            { numerals: [2, 3], text: "Create a 2/2 green Bear creature token." },
          ],
        },
      },
    });
    expect(sent.rules_text).toBe(rules);
    expect(sent.back_face ?? null).toBeNull();
  });
});

// TODO 4.5d — the TEXTURED saga (`saganyx`, the saga frame's Variations
// skin and a new saga's default look): a fill on it is a SAGA fill (its
// chapters kept — the #838 check: the kind read "enchantment" off the
// skin and folded the rows away), and a NEW saga a fill makes from another
// kind takes the creator's default switch (textured where verified; the
// saga frame for a Legendary one).
describe("the textured saga and the AI dialog (TODO 4.5d)", () => {
  const TEXTURED = [...VERIFIED, ...COLOURS.map((k) => frameComboKey("saganyx", k))];
  const radio = (group: string, label: RegExp) => {
    const radios = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
    const found = Array.from(radios?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? ""));
    if (!found) throw new Error(`no ${group} ${label}`);
    return found;
  };
  const goTo = async (step: RegExp) => {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
    if (button) await click(button);
  };
  /** A new white saga — on the textured look, the switch's pick — with one
   *  chapter the maker typed. */
  const newTexturedSaga = async () => {
    await click(radio("Card type", /^Saga/));
    await click(radio("Color identity", /^white/i));
    await goTo(/^text/i);
    if (!document.querySelector("[data-field='saga_chapters.0.text']")) {
      await click(screen.getByRole("button", { name: /Add chapter/ }));
    }
    const chapter = document.querySelector<HTMLElement>("[data-field='saga_chapters.0.text']")!;
    await act(async () => {
      chapter.textContent = "Draw a card.";
      fireEvent.input(chapter);
      fireEvent.blur(chapter);
    });
  };

  it("a fill on the textured look with the rules unticked keeps the maker's chapter rows — the saga kind, not an enchantment", async () => {
    dialog.want = ["card_type", "title", "art"];
    const sent = await fillAndSave(
      "saga",
      { title: "The Long Siege", card_type: "enchantment", supertype: null, subtypes: ["Saga"], frame_template: "saganyx" },
      TEXTURED,
      newTexturedSaga,
    );
    // The plan was asked to keep the textured look (the card's skin).
    expect(jobs.posted[0]).toMatchObject({ design_kind: "saga", layout_skin: "saganyx" });
    expect(sent.frame_style).toMatchObject({ template: "saganyx" });
    expect(sent.title).toBe("The Long Siege");
    expect(sent.rules_text).toBe("I — Draw a card.");
    expect(sent.face_content).toMatchObject({ saga: { chapters: [{ numerals: [1], text: "Draw a card." }] } });
  });

  it("…as it does on the saga frame", async () => {
    dialog.want = ["card_type", "title", "art"];
    const sent = await fillAndSave(
      "saga",
      { title: "The Long Siege", card_type: "enchantment", supertype: null, subtypes: ["Saga"], frame_template: "saga" },
      VERIFIED,
      newTexturedSaga,
    );
    expect(sent.frame_style).toMatchObject({ template: "saga" });
    expect(sent.rules_text).toBe("I — Draw a card.");
  });

  const SAGA_FILL = {
    title: "The Long Siege",
    cost: "{2}{W}",
    card_type: "enchantment",
    supertype: null,
    subtypes: ["Saga"],
    color_identity: ["white"],
    rules_text: `${sagaReminder(3)}\nI — Draw a card.\nII, III — Create a 1/1 white Soldier creature token.`,
    flavor_text: null,
    power: null,
    toughness: null,
    frame_template: "saga",
  };

  it("a NEW saga the fill makes from another kind takes the switch's answer: the textured saga where it is verified in the fill's colour", async () => {
    const sent = await fillAndSave("saga", SAGA_FILL, TEXTURED);
    expect(sent.frame_style).toMatchObject({ template: "saganyx" });
  });

  it("…the saga frame where the textured look isn't verified in that colour, for a Legendary saga, and for a colourless one", async () => {
    const notWhite = TEXTURED.filter((key) => key !== frameComboKey("saganyx", "w"));
    expect((await fillAndSave("saga", SAGA_FILL, notWhite)).frame_style).toMatchObject({ template: "saga" });
    cleanup();
    actions.createCardAction.mockReset();
    actions.createCardAction.mockResolvedValue({ ok: true, cardId: "card-1", slug: "made" });
    toast.success.mockReset();
    expect((await fillAndSave("saga", { ...SAGA_FILL, supertype: "Legendary" }, TEXTURED)).frame_style).toMatchObject({ template: "saga" });
    cleanup();
    actions.createCardAction.mockReset();
    actions.createCardAction.mockResolvedValue({ ok: true, cardId: "card-1", slug: "made" });
    toast.success.mockReset();
    expect((await fillAndSave("saga", { ...SAGA_FILL, cost: "{3}", color_identity: [] }, TEXTURED)).frame_style).toMatchObject({ template: "saga" });
  });
});

describe("a two-part card from the AI dialog: its second part in back_face, as the creator saves one", () => {
  it("split — the second half and each part's colour; color_identity the whole card's", async () => {
    const sent = await fillAndSave("split", {
      title: "Emberlash",
      cost: "{1}{R}",
      card_type: "instant",
      supertype: null,
      subtypes: [],
      color_identity: ["red", "blue", "multicolor"],
      rules_text: "Emberlash deals 2 damage to any target.",
      flavor_text: null,
      power: null,
      toughness: null,
      frame_template: "split",
      back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card.", color_identity: ["blue"], art_url: ART },
      part_color: true,
      first_part_color: ["red"],
    });
    // The one picture, in the confirm's words.
    expect(confirm.calls[0]!.description).toContain("paints its one picture");
    expect(sent).toMatchObject({
      card_type: "instant",
      frame_style: expect.objectContaining({ template: "split", partColor: true, firstPartColor: ["red"] }),
      back_face: { title: "Frostbind", cost: "{1}{U}", card_type: "instant", rules_text: "Tap target permanent. Draw a card.", color_identity: ["blue"] },
    });
    // The whole card: red and blue, the creator's single-select gold (as
    // a Fire // Ice import saves it — M2), never the first half's red.
    expect(sent.color_identity).toEqual(["multicolor"]);
    // The right half's own window: the SAME stored picture (owner
    // 2026-10-28), fitted to its window as any picture that lands is.
    expect(sent.back_face).toMatchObject({ art_url: ART, art_position: fitArtToWindow() });
    expect(sent.art_url).toBe(ART);
  });

  it("a second run on the same kind pins the second part's kept fields and never overwrites them", async () => {
    const back = { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card.", color_identity: ["blue"] };
    dialog.kind = "split";
    jobs.fill = {
      art_url: ART,
      title: "Emberlash",
      cost: "{1}{R}",
      card_type: "instant",
      supertype: null,
      subtypes: [],
      color_identity: ["red", "blue", "multicolor"],
      rules_text: "Emberlash deals 2 damage to any target.",
      frame_template: "split",
      back_face: back,
      part_color: true,
      first_part_color: ["red"],
    };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED} />);
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // The first run: the card wasn't of the kind yet — nothing pinned.
    expect(jobs.posted[0]!.locked).not.toHaveProperty("back_face");
    // The maker keeps the names and the rules; the AI rewrites the costs.
    dialog.want = ["card_type", "cost"];
    jobs.fill = { card_type: "instant", supertype: null, subtypes: [], cost: "{R}", frame_template: "split", back_face: { card_type: "instant", supertype: null, subtypes: [], cost: "{U}", color_identity: ["blue"] }, part_color: true, first_part_color: ["red"] };
    toast.success.mockClear();
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(jobs.posted[1]!.locked).toMatchObject({ back_face: { title: "Frostbind", rules_text: "Tap target permanent. Draw a card." } });
    expect((jobs.posted[1]!.locked as { back_face: Record<string, unknown> }).back_face).not.toHaveProperty("cost");
    actions.createCardAction.mockClear();
    await click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const sent = actions.createCardAction.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent.back_face).toMatchObject({ title: "Frostbind", cost: "{U}", rules_text: "Tap target permanent. Draw a card." });
  });

  it("adventure — the spell on its page, an Adventure", async () => {
    const sent = await fillAndSave("adventure", {
      title: "Hearthwood Giant",
      cost: "{3}{G}",
      card_type: "creature",
      supertype: null,
      subtypes: ["Giant"],
      color_identity: ["green"],
      rules_text: "Reach",
      flavor_text: null,
      power: "4",
      toughness: "4",
      frame_template: "adventure",
      back_face: { card_type: "instant", supertype: null, subtypes: ["Adventure"], title: "Stomp Through", cost: "{1}{G}", rules_text: "Target creature you control gets +2/+2 until end of turn.", color_identity: ["green"] },
      part_color: true,
    });
    expect(sent).toMatchObject({
      card_type: "creature",
      power: "4",
      frame_style: expect.objectContaining({ template: "adventure", partColor: true }),
      back_face: { title: "Stomp Through", card_type: "instant", subtypes: ["Adventure"], cost: "{1}{G}" },
    });
  });

  it("aftermath — the aftermath half in its own colour", async () => {
    const sent = await fillAndSave("aftermath", {
      title: "Cleave",
      cost: "{2}{R}",
      card_type: "sorcery",
      supertype: null,
      subtypes: [],
      color_identity: ["red", "green", "multicolor"],
      rules_text: "Cleave deals 4 damage to target creature.",
      flavor_text: null,
      power: null,
      toughness: null,
      frame_template: "aftermath",
      back_face: {
        card_type: "sorcery",
        supertype: null,
        subtypes: [],
        title: "Regrowth Rite",
        cost: "{3}{G}",
        rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCreate two 2/2 green Wolf creature tokens.",
        color_identity: ["green"],
        art_url: ART,
      },
      part_color: true,
      first_part_color: ["red"],
    });
    expect(sent).toMatchObject({
      card_type: "sorcery",
      color_identity: ["multicolor"],
      frame_style: expect.objectContaining({ template: "aftermath", partColor: true, firstPartColor: ["red"] }),
      back_face: { title: "Regrowth Rite", cost: "{3}{G}", card_type: "sorcery", color_identity: ["green"], art_url: ART, art_position: fitArtToWindow() },
    });
  });

  it("prepare — the spell on its page", async () => {
    const sent = await fillAndSave("prepare", {
      title: "Lantern Scholar",
      cost: "{2}{W}",
      card_type: "creature",
      supertype: null,
      subtypes: ["Human", "Cleric"],
      color_identity: ["white"],
      rules_text: "Flying\nThis creature enters prepared. (While it's prepared, you may cast a copy of its spell. Doing so unprepares it.)",
      flavor_text: null,
      power: "2",
      toughness: "3",
      frame_template: "prepare",
      back_face: { card_type: "sorcery", supertype: null, subtypes: [], title: "Gentle Recall", cost: "{W}", rules_text: "You gain 3 life.", color_identity: ["white"] },
      part_color: true,
    });
    expect(sent).toMatchObject({
      card_type: "creature",
      frame_style: expect.objectContaining({ template: "prepare", partColor: true }),
      back_face: { title: "Gentle Recall", cost: "{W}", card_type: "sorcery", rules_text: "You gain 3 life." },
    });
  });

  // TODO 4.27b: a card on the extended-art Prepare dress (a Variations
  // skin of `prepare`) keeps it through a fill — the plan is asked to keep
  // it (layout_skin) and judges the filled card there, each part's colour
  // included (layoutFrameFitOf, lib/ai/layout-design.ts). The PLAN'S frame
  // is the answer: a fill it kept on the dress stays there, and a fill it
  // moved to `prepare` stays on `prepare` — said in a toast where the dress
  // lacks one of the card's colours. (Until the skin-verdict fix the
  // creator re-tried the dress in the fill's FIRST part's colour and put a
  // fill the plan had moved back on it: a {R} creature // {W} spell on a
  // dress verified in red only, which the save's second-part gate —
  // partColorGateError — then refused.) The dress is re-tried only for a
  // fill the plan never judged on it (one offered back after the tab was
  // closed), and only where the save's gates take both parts' colours.
  const PREPARE_FILL = {
    title: "Lantern Scholar",
    cost: "{2}{W}",
    card_type: "creature",
    supertype: null,
    subtypes: ["Human", "Cleric"],
    color_identity: ["white"],
    rules_text: "Flying\nThis creature enters prepared. (While it's prepared, you may cast a copy of its spell. Doing so unprepares it.)",
    flavor_text: null,
    power: "2",
    toughness: "3",
    back_face: { card_type: "sorcery", supertype: null, subtypes: [], title: "Gentle Recall", cost: "{W}", rules_text: "You gain 3 life.", color_identity: ["white"] },
    part_color: true,
  };
  /** A first fill lands the card on the dress (the plan kept it there);
   *  the second comes back on `planFrame`, the plan's answer for it. */
  const onTheDress = (planFrame: string) => async () => {
    jobs.fill = { ...jobs.fill, frame_template: "extendedartprepare" };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(jobs.posted[0]).not.toHaveProperty("layout_skin");
    toast.success.mockClear();
    jobs.fill = { ...jobs.fill, frame_template: planFrame, title: "Lantern Sage" };
  };
  const DRESS = (keys: string[]) => keys.map((k) => frameComboKey("extendedartprepare", k));

  it("prepare on the extended-art dress — a fill the plan kept on the dress stays there", async () => {
    const verified = [...VERIFIED, ...DRESS(COLOURS)];
    const sent = await fillAndSave("prepare", { ...PREPARE_FILL, frame_template: "extendedartprepare" }, verified, onTheDress("extendedartprepare"));
    expect(jobs.posted[1]).toMatchObject({ design_kind: "prepare", layout_skin: "extendedartprepare" });
    expect(sent).toMatchObject({ title: "Lantern Sage", frame_style: expect.objectContaining({ template: "extendedartprepare" }) });
    expect(toast.info).not.toHaveBeenCalledWith(expect.stringContaining("isn't available"));
  });

  it("prepare on the extended-art dress — a fill the plan moved to the Prepare frame stays there, never put back on the dress", async () => {
    // A DELIBERATE change (the skin-verdict fix): main pinned a re-try here
    // — the plan's `prepare` read as an older server's fallback and the card
    // put back on the dress wherever it was verified in the fill's colour.
    // The plan judged this card on the dress (layout_skin) with every gate
    // the save runs, and moved it: that answer stands — the creator can't
    // see each reason the plan had, and its one-colour re-try put cards the
    // save refuses on the dress (the {R} // {W} case below).
    const verified = [...VERIFIED, ...DRESS(COLOURS)];
    const sent = await fillAndSave("prepare", { ...PREPARE_FILL, frame_template: "extendedartprepare" }, verified, onTheDress("prepare"));
    expect(jobs.posted[1]).toMatchObject({ design_kind: "prepare", layout_skin: "extendedartprepare" });
    expect(sent).toMatchObject({ title: "Lantern Sage", frame_style: expect.objectContaining({ template: "prepare" }) });
    // (The dress lacks none of the card's colours: no colour to name.)
    expect(toast.info).not.toHaveBeenCalledWith(expect.stringContaining("isn't available"));
  });

  it("prepare on the extended-art dress — short of the dress in the fill's colour, the Prepare frame, said in a toast", async () => {
    // The dress is verified in white for the first fill only… the second
    // fill comes back blue, where only `prepare` is.
    const verified = [...VERIFIED, ...DRESS(["w"])];
    const blue = async () => {
      await onTheDress("prepare")();
      jobs.fill = { ...jobs.fill, color_identity: ["blue"], cost: "{2}{U}", back_face: { ...PREPARE_FILL.back_face, cost: "{U}", color_identity: ["blue"] } };
    };
    const sent = await fillAndSave("prepare", { ...PREPARE_FILL, frame_template: "extendedartprepare" }, verified, blue);
    expect(sent).toMatchObject({ color_identity: ["blue"], frame_style: expect.objectContaining({ template: "prepare" }) });
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/isn't available in blue yet — using /));
  });

  // The {R} creature // {W} spell: the dress verified in red only, `prepare`
  // (its pages too) in every colour. The plan judged the card on the dress,
  // found no white page there and answered `prepare` with each part in its
  // own colour — main's creator put it back on the dress (red, the FIRST
  // part's colour, is verified there) and the save refused the white page.
  const RED_CREATURE = { ...PREPARE_FILL, cost: "{2}{R}", color_identity: ["red"], back_face: { ...PREPARE_FILL.back_face, cost: "{R}", color_identity: ["red"] } };
  const WHITE_SPELL = { ...PREPARE_FILL.back_face, cost: "{W}", color_identity: ["white"] };
  /** What the save's own gates say of a payload (lib/cards/actions.ts):
   *  the card's frame in its colour, the second part's in its own. */
  const saveGates = (sent: Record<string, unknown>, verified: string[]) => {
    const template = (sent.frame_style as { template: string }).template;
    const published = new Set(verified);
    return [
      frameGateError(template, sent.color_identity as ColorIdentity[], published),
      partColorGateError(template, (sent.back_face as { color_identity: ColorIdentity[] }).color_identity, published),
    ];
  };

  it("a {R} creature // {W} spell Prepare fill on a dress verified in red only saves on the Prepare frame, each part in its own colour", async () => {
    const verified = [...VERIFIED, ...DRESS(["r"])];
    const whiteSpell = async () => {
      await onTheDress("prepare")();
      jobs.fill = { ...jobs.fill, part_color: true, back_face: WHITE_SPELL };
    };
    const sent = await fillAndSave("prepare", { ...RED_CREATURE, frame_template: "extendedartprepare" }, verified, whiteSpell);
    expect(jobs.posted[1]).toMatchObject({ design_kind: "prepare", layout_skin: "extendedartprepare" });
    expect(sent).toMatchObject({
      title: "Lantern Sage",
      color_identity: ["red"],
      frame_style: expect.objectContaining({ template: "prepare", partColor: true }),
      back_face: expect.objectContaining({ title: "Gentle Recall", cost: "{W}", color_identity: ["white"] }),
    });
    // The save's gates take it — where the dress (main's landing) refused
    // the white page.
    expect(saveGates(sent, verified)).toEqual([null, null]);
    expect(partColorGateError("extendedartprepare", ["white"], new Set(verified))).not.toBeNull();
    // …and the maker is told why the card left the dress.
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/isn't available in white yet — using /));
  });

  // A fill offered back after the tab was closed ("finished while you were
  // away"): no request on this page, so nothing says the plan judged the
  // card on the dress — the dress the maker has it on is re-tried, but only
  // where the save's gates take BOTH parts' colours there.
  const AWAY = "An AI generation finished while you were away.";
  async function applyAwayFill(verified: string[]) {
    const away = { ...RED_CREATURE, title: "Lantern Sage", back_face: WHITE_SPELL, part_color: true, frame_template: "prepare" };
    const live = globalThis.fetch as unknown as (url: string, init?: { body?: string }) => Promise<Response>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { body?: string }) =>
        String(url).startsWith("/api/ai/card-fill?")
          ? new Response(JSON.stringify({ ok: true, fill: { jobId: "job-away", result: away, createdAt: "2026-12-09T00:00:00.000Z" } }), { status: 200 })
          : live(url, init),
      ),
    );
    dialog.kind = "prepare";
    jobs.fill = { art_url: ART, artist_credit: "Tester", deck_id: null, rarity: "uncommon", ...RED_CREATURE, frame_template: "extendedartprepare" };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={verified} />);
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(AWAY, expect.anything()));
    // The maker's own fill puts the card on the dress (the plan kept it there)…
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    // …then the offered fill is applied.
    const offer = toast.info.mock.calls.find(([message]) => message === AWAY)![1] as { action: { onClick: () => void } };
    await act(async () => offer.action.onClick());
    await waitFor(() => expect(save().disabled).toBe(false));
    await click(save());
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as Record<string, unknown>;
    expect(createCardSchema.safeParse(payload).success).toBe(true);
    return payload;
  }

  it("a fill offered back after the tab was closed is put back on the dress where the dress takes both parts' colours", async () => {
    const verified = [...VERIFIED, ...DRESS(["r", "w"])];
    const sent = await applyAwayFill(verified);
    expect(sent).toMatchObject({
      title: "Lantern Sage",
      color_identity: ["red"],
      frame_style: expect.objectContaining({ template: "extendedartprepare", partColor: true }),
      back_face: expect.objectContaining({ color_identity: ["white"] }),
    });
    expect(saveGates(sent, verified)).toEqual([null, null]);
    expect(toast.info).not.toHaveBeenCalledWith(expect.stringContaining("isn't available"));
  });

  it("…and stays on the Prepare frame where the dress lacks the spell's colour, said in a toast", async () => {
    const verified = [...VERIFIED, ...DRESS(["r"])];
    const sent = await applyAwayFill(verified);
    expect(sent).toMatchObject({
      color_identity: ["red"],
      frame_style: expect.objectContaining({ template: "prepare", partColor: true }),
      back_face: expect.objectContaining({ color_identity: ["white"] }),
    });
    expect(saveGates(sent, verified)).toEqual([null, null]);
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/isn't available in white yet — using /));
  });

  it("flip — the flipped side with its own power / toughness and no cost", async () => {
    const sent = await fillAndSave("flip", {
      title: "Ashen Apprentice",
      cost: "{1}{R}",
      card_type: "creature",
      supertype: "Legendary",
      subtypes: ["Human", "Wizard"],
      color_identity: ["red"],
      rules_text: "Whenever you cast an instant or sorcery spell, put a ki counter on Ashen Apprentice. Then if it has two or more ki counters on it, flip it.",
      flavor_text: null,
      power: "1",
      toughness: "2",
      frame_template: "flip",
      back_face: { card_type: "creature", supertype: "Legendary", subtypes: ["Human", "Wizard"], title: "Ashen Pyromancer", rules_text: "Whenever you cast an instant or sorcery spell, Ashen Pyromancer deals 1 damage to each opponent.", power: "3", toughness: "3" },
    });
    expect(sent).toMatchObject({
      frame_style: expect.objectContaining({ template: "flip" }),
      back_face: { title: "Ashen Pyromancer", card_type: "creature", supertype: "Legendary", power: "3", toughness: "3" },
    });
    expect(sent.back_face).not.toHaveProperty("cost");
  });
});

// The #636 check, through the real form: the second part the plan judged is
// the one the form holds — a name and cost the maker didn't tick, no stale
// field from another kind — and an AI landing is no misleading frame toast.
describe("the fill the plan judged is the card the form saves (the #636 check)", () => {
  const SPLIT_FRONT = {
    title: "Emberlash",
    cost: "{1}{U}",
    card_type: "instant",
    supertype: null,
    subtypes: [],
    color_identity: ["blue"],
    rules_text: "Draw two cards.",
    flavor_text: null,
    power: null,
    toughness: null,
    frame_template: "split",
  };

  it("Title and Cost unticked on a new card: the half's name and cost come from the AI, so Save is not blocked", async () => {
    dialog.want = ["card_type", "color_identity", "rules_text", "art"];
    // What the step hands for those ticks now (fillSecondPartOf: an unticked
    // field the card holds no value for is written).
    const sent = await fillAndSave("split", {
      card_type: "instant",
      supertype: null,
      subtypes: [],
      color_identity: ["blue"],
      rules_text: "Draw two cards.",
      frame_template: "split",
      back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent.", color_identity: ["blue"], art_url: ART },
      part_color: true,
    }, VERIFIED, async () => {
      // The maker's own front title (kept: Title unticked).
      await click(screen.getAllByTitle("Go to Identity")[0]!);
      const title = document.querySelector<HTMLInputElement>("input[name='title']")!;
      await act(async () => {
        fireEvent.change(title, { target: { value: "Emberlash" } });
        fireEvent.blur(title);
      });
    });
    expect(jobs.posted[0]!.locked).toMatchObject({ title: "Emberlash" });
    expect(sent.title).toBe("Emberlash");
    expect(sent.back_face).toMatchObject({ title: "Frostbind", cost: "{1}{U}", color_identity: ["blue"] });
    expect(sent.frame_style).toMatchObject({ partColor: true });
  });

  it("onto another kind: the old second part's fields are gone (a flip side's P/T never rides onto a split half)", async () => {
    dialog.kind = "flip";
    jobs.fill = {
      art_url: ART,
      title: "Ashen Apprentice",
      cost: "{1}{R}",
      card_type: "creature",
      supertype: "Legendary",
      subtypes: ["Human"],
      color_identity: ["red"],
      rules_text: "Haste",
      power: "1",
      toughness: "2",
      frame_template: "flip",
      back_face: { card_type: "creature", supertype: "Legendary", subtypes: ["Human"], title: "Ashen Pyromancer", rules_text: "Haste", power: "3", toughness: "3" },
    };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED} />);
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    toast.success.mockClear();
    dialog.kind = "split";
    jobs.fill = { ...SPLIT_FRONT, back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{U}", rules_text: "Tap target permanent.", color_identity: ["blue"], art_url: ART }, part_color: true };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const sent = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as { back_face: Record<string, unknown> };
    expect(sent.back_face).toMatchObject({ title: "Frostbind", card_type: "instant" });
    for (const key of ["power", "toughness", "supertype"]) expect(sent.back_face, key).not.toHaveProperty(key);
  });

  it("a new (colourless) card filled as a blue split: no 'isn't available in colorless' toast — the kind is judged in the fill's colour", async () => {
    const blueSplitOnly = [...VERIFIED.filter((key) => !key.startsWith("split/")), frameComboKey("split", "u")];
    await fillAndSave(
      "split",
      { ...SPLIT_FRONT, back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{U}", rules_text: "Tap target permanent.", color_identity: ["blue"], art_url: ART }, part_color: true },
      blueSplitOnly,
    );
    const infos = toast.info.mock.calls.map((call) => String(call[0]));
    expect(infos.filter((message) => /isn't available in|Switched to/.test(message))).toEqual([]);
  });
});

// TODO 4.5e, PR 2: a leveler from the AI dialog — the Leveler kind on its
// frame, its levels in its one rules text (no second part), saved as the
// creator saves one.
describe("a leveler from the AI dialog", () => {
  const LEVELS = [
    "Level up {1}{U} ({1}{U}: Put a level counter on this. Level up only as a sorcery.)",
    "LEVEL 1-3",
    "2/3",
    "Flying",
    "LEVEL 4+",
    "3/4",
    "Flying",
    "Whenever this creature attacks, draw a card.",
  ].join("\n");

  it("lands on the leveler frame as the Leveler kind, its text as the AI wrote it, no back face", async () => {
    const sent = await fillAndSave(
      "leveler",
      {
        title: "Tidewatch Initiate",
        cost: "{1}{U}",
        card_type: "creature",
        supertype: null,
        subtypes: ["Merfolk", "Wizard"],
        color_identity: ["blue"],
        rules_text: LEVELS,
        flavor_text: null,
        power: "1",
        toughness: "2",
        frame_template: "m15leveler",
      },
      [...VERIFIED, ...COLOURS.map((k) => frameComboKey("m15leveler", k))],
    );
    expect(sent).toMatchObject({
      card_type: "creature",
      rules_text: LEVELS,
      power: "1",
      toughness: "2",
      frame_style: expect.objectContaining({ template: "m15leveler" }),
    });
    // (No second part: the payload's back face is the empty one any
    // one-faced new card sends.)
    expect(sent.back_face ?? null).toBeNull();
    expect(sent.face_content ?? null).toBeNull();
    // ONE picture, one credit — and the confirm says so with no "both parts".
    expect(JSON.stringify(confirm.calls.at(-1))).not.toMatch(/both parts/);
    // The plan was asked for the Leveler layout (the kind the dialog picked).
    expect(jobs.posted.at(-1)).toMatchObject({ kind: "card_fill", design_kind: "leveler" });
  });
});

// TODO 4.27 and 4.7 (the Omen and Prototype frames' AI PR): each from the AI
// dialog — its kind on its frame — saved as the creator saves one.
describe("an Omen card and a prototype from the AI dialog", () => {
  const OMEN_SPELL = "Create a 3/3 green Beast creature token. (Then shuffle this card into its owner's library.)";

  it("an Omen: the spell on its page in the back face, \"— Omen\", the page in its own colour", async () => {
    const sent = await fillAndSave(
      "omen",
      {
        title: "Thornback Regent",
        cost: "{4}{G}",
        card_type: "creature",
        supertype: null,
        subtypes: ["Dragon"],
        color_identity: ["green"],
        rules_text: "Flying",
        flavor_text: null,
        power: "4",
        toughness: "4",
        frame_template: "omen",
        back_face: { card_type: "sorcery", supertype: null, subtypes: ["Omen"], title: "Call of the Grove", cost: "{1}{G}", rules_text: OMEN_SPELL, color_identity: ["green"] },
        part_color: true,
      },
      [...VERIFIED, ...COLOURS.map((k) => frameComboKey("omen", k))],
    );
    expect(sent).toMatchObject({
      card_type: "creature",
      frame_style: expect.objectContaining({ template: "omen", partColor: true }),
      // (Print typography curls the apostrophe, as every fill's text.)
      back_face: { title: "Call of the Grove", cost: "{1}{G}", card_type: "sorcery", subtypes: ["Omen"], rules_text: OMEN_SPELL.replace("'", "’") },
    });
    // ONE picture (the page has none of its own), one credit.
    expect(confirm.calls.at(-1)!.description).toContain("paints its one picture");
    expect(jobs.posted.at(-1)).toMatchObject({ kind: "card_fill", design_kind: "omen" });
  });

  it("a prototype: the Prototype kind on its frame, its Prototype line in its one rules text, no back face", async () => {
    const rules = `Prototype {1}{W} — 2/2 (You may cast this spell with different mana cost, color, and size. It keeps its abilities and types.)\nVigilance`;
    const sent = await fillAndSave(
      "prototype",
      {
        title: "Bastion Sentry",
        cost: "{6}",
        card_type: "creature",
        supertype: "Artifact",
        subtypes: ["Construct"],
        color_identity: ["white"],
        rules_text: rules,
        flavor_text: null,
        power: "5",
        toughness: "5",
        frame_template: "prototype",
      },
      [...VERIFIED, ...COLOURS.map((k) => frameComboKey("prototype", k))],
    );
    expect(sent).toMatchObject({
      card_type: "creature",
      supertype: "Artifact",
      color_identity: ["white"],
      rules_text: rules,
      power: "5",
      toughness: "5",
      frame_style: expect.objectContaining({ template: "prototype" }),
    });
    expect(sent.back_face ?? null).toBeNull();
    expect(sent.face_content ?? null).toBeNull();
    expect(JSON.stringify(confirm.calls.at(-1))).not.toMatch(/both parts/);
    expect(jobs.posted.at(-1)).toMatchObject({ kind: "card_fill", design_kind: "prototype" });
  });
});

// Room PR 2c: a Room from the AI dialog — the doors poured into the
// creator's own paths (the left door the card's fields, the right door
// back_face.*), saved as a Room made by hand saves.
describe("a Room from the AI dialog", () => {
  const ROOM_VERIFIED = [...VERIFIED, ...COLOURS.map((k) => frameComboKey("room", k))];
  const ROOM_FILL = {
    title: "Mildewed Study",
    cost: "{1}{W}",
    card_type: "enchantment",
    supertype: null,
    subtypes: ["Room"],
    color_identity: ["white", "blue", "multicolor"],
    rules_text: "When you unlock this door, create a 1/1 white Spirit creature token with flying.",
    flavor_text: null,
    power: null,
    toughness: null,
    frame_template: "room",
    back_face: {
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Room"],
      title: "Hall of Portraits",
      cost: "{3}{U}",
      rules_text: "When you unlock this door, draw two cards.",
      color_identity: ["blue"],
    },
    part_color: true,
    first_part_color: ["white"],
  };

  it("lands on the Room frame as the Room kind: the right door in back_face, each door in its own colour, one picture", async () => {
    const sent = await fillAndSave("room", ROOM_FILL, ROOM_VERIFIED);
    expect(sent).toMatchObject({
      title: "Mildewed Study",
      cost: "{1}{W}",
      card_type: "enchantment",
      subtypes: ["Room"],
      rules_text: ROOM_FILL.rules_text,
      frame_style: expect.objectContaining({ template: "room", partColor: true, firstPartColor: ["white"] }),
      back_face: {
        title: "Hall of Portraits",
        cost: "{3}{U}",
        card_type: "enchantment",
        subtypes: ["Room"],
        rules_text: "When you unlock this door, draw two cards.",
        color_identity: ["blue"],
      },
    });
    // The whole card's colour (M2), the creator's single-select gold.
    expect(sent.color_identity).toEqual(["multicolor"]);
    // ONE picture: the right door has no window of its own.
    expect(sent.back_face).not.toHaveProperty("art_url");
    expect(confirm.calls.at(-1)!.description).toContain("paints its one picture");
    expect(jobs.posted.at(-1)).toMatchObject({ kind: "card_fill", design_kind: "room" });
    expect(jobs.posted.at(-1)!.locked).not.toHaveProperty("room_door");
  });

  it("a fill of the left door's rules text alone: marked a door's, the right door pinned and saved as it was", async () => {
    dialog.kind = "room";
    jobs.fill = { art_url: ART, ...ROOM_FILL };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={ROOM_VERIFIED} />);
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    dialog.want = ["rules_text"];
    jobs.fill = { rules_text: "When you unlock this door, you gain 3 life." };
    toast.success.mockClear();
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // (The Rules text tick is both doors' in the dialog; a fill that keeps
    // the kind writes the left door's alone — the right door's stays.)
    expect(jobs.posted[1]!.locked).toMatchObject({ room_door: true, back_face: { title: "Hall of Portraits", cost: "{3}{U}" } });
    actions.createCardAction.mockClear();
    await click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const sent = actions.createCardAction.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({ rules_text: "When you unlock this door, you gain 3 life.", title: "Mildewed Study", cost: "{1}{W}" });
    expect(sent.back_face).toMatchObject({ title: "Hall of Portraits", cost: "{3}{U}", rules_text: "When you unlock this door, draw two cards." });
  });

  // The borderless Room is a pick, never a landing — but a card already on
  // it keeps it through a fill (the request names it: layout_skin), and the
  // plan's frame is the answer, as the extended-art Prepare dress's.
  const onBorderless = (planFrame: string) => async () => {
    jobs.fill = { ...jobs.fill, frame_template: "m15borderlessroom" };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(jobs.posted[0]).not.toHaveProperty("layout_skin");
    toast.success.mockClear();
    jobs.fill = { ...jobs.fill, frame_template: planFrame, title: "Mildewed Library" };
  };
  const BORDERLESS = [...ROOM_VERIFIED, ...COLOURS.map((k) => frameComboKey("m15borderlessroom", k))];

  it("a card on the borderless Room is asked to keep it, and a fill the plan kept there stays there", async () => {
    const sent = await fillAndSave("room", { ...ROOM_FILL, frame_template: "m15borderlessroom" }, BORDERLESS, onBorderless("m15borderlessroom"));
    expect(jobs.posted[1]).toMatchObject({ design_kind: "room", layout_skin: "m15borderlessroom" });
    expect(sent).toMatchObject({ title: "Mildewed Library", frame_style: expect.objectContaining({ template: "m15borderlessroom", partColor: true }) });
  });

  it("…and a fill the plan moved to the Room frame stays there, never put back on the borderless one", async () => {
    const sent = await fillAndSave("room", { ...ROOM_FILL, frame_template: "m15borderlessroom" }, BORDERLESS, onBorderless("room"));
    expect(jobs.posted[1]).toMatchObject({ design_kind: "room", layout_skin: "m15borderlessroom" });
    expect(sent).toMatchObject({ frame_style: expect.objectContaining({ template: "room" }) });
  });
});

// TODO 4.27's Room follow-up (e): a PLAIN fill (Card type unticked) of a
// split, aftermath or Room card's Colour or Cost designs the LEFT part
// alone. The creator sends the right part as the maker keeps it
// (`kept_part`: context, and the colour the server keeps in the card's
// whole colour — lib/ai/two-part-fill.ts) and pours back the whole colour
// and the left half's own colour, never touching the right part.
describe("a plain Colour or Cost fill of a two-part card keeps its right part", () => {
  const VERIFIED_ALL = [...VERIFIED, ...COLOURS.map((k) => frameComboKey("room", k))];
  const CARDS = {
    split: {
      fill: {
        title: "Emberlash",
        cost: "{1}{R}",
        card_type: "instant",
        supertype: null,
        subtypes: [],
        color_identity: ["red", "blue", "multicolor"],
        rules_text: "Emberlash deals 2 damage to any target.",
        flavor_text: null,
        power: null,
        toughness: null,
        frame_template: "split",
        back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card.", color_identity: ["blue"] },
        part_color: true,
        first_part_color: ["red"],
      },
      kept: { kind: "split", title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card.", color_identity: ["blue"], template: "split", part_color: true },
    },
    aftermath: {
      fill: {
        title: "Cleave",
        cost: "{2}{R}",
        card_type: "sorcery",
        supertype: null,
        subtypes: [],
        color_identity: ["red", "green", "multicolor"],
        rules_text: "Cleave deals 4 damage to target creature.",
        flavor_text: null,
        power: null,
        toughness: null,
        frame_template: "aftermath",
        back_face: { card_type: "sorcery", supertype: null, subtypes: [], title: "Regrowth Rite", cost: "{3}{G}", rules_text: "Create two 2/2 green Wolf creature tokens.", color_identity: ["green"] },
        part_color: true,
        first_part_color: ["red"],
      },
      kept: { kind: "aftermath", title: "Regrowth Rite", cost: "{3}{G}", rules_text: "Create two 2/2 green Wolf creature tokens.", color_identity: ["green"], template: "aftermath", part_color: true },
    },
    room: {
      fill: {
        title: "Mildewed Study",
        cost: "{1}{W}",
        card_type: "enchantment",
        supertype: null,
        subtypes: ["Room"],
        color_identity: ["white", "blue", "multicolor"],
        rules_text: "When you unlock this door, create a 1/1 white Spirit creature token with flying.",
        flavor_text: null,
        power: null,
        toughness: null,
        frame_template: "room",
        back_face: { card_type: "enchantment", supertype: null, subtypes: ["Room"], title: "Hall of Portraits", cost: "{3}{U}", rules_text: "When you unlock this door, draw two cards.", color_identity: ["blue"] },
        part_color: true,
        first_part_color: ["white"],
      },
      kept: { kind: "room", title: "Hall of Portraits", cost: "{3}{U}", rules_text: "When you unlock this door, draw two cards.", color_identity: ["blue"], template: "room", part_color: true },
    },
  } as const;
  type Kind = keyof typeof CARDS;
  const KINDS = Object.keys(CARDS) as Kind[];

  /** A two-part card made by a layout fill, then a PLAIN fill of `want`
   *  handing back `fill`: the request it sent, and the card it saves. */
  async function plainFill(kind: Kind, want: string[], fill: Record<string, unknown>) {
    dialog.kind = kind;
    jobs.fill = { art_url: ART, ...CARDS[kind].fill };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED_ALL} />);
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    toast.success.mockClear();
    dialog.plain = true;
    dialog.want = want;
    jobs.fill = fill;
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    await click(save());
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const sent = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as Record<string, unknown>;
    expect(createCardSchema.safeParse(sent).success).toBe(true);
    return { request: jobs.posted[1]!, sent };
  }

  it.each(KINDS)("%s — a Colour fill sends the kept right part, and saves the whole card's colour with the left part's own", async (kind) => {
    const card = CARDS[kind];
    // The server's answer (withKeptPartColours): the left part designed
    // BLACK, the whole card black and the right part's colour.
    const { request, sent } = await plainFill(kind, ["color_identity", "cost"], {
      cost: "{1}{B}",
      color_identity: kind === "aftermath" ? ["black", "green", "multicolor"] : ["black", "blue", "multicolor"],
      part_color: true,
      first_part_color: ["black"],
    });
    expect(request).not.toHaveProperty("design_kind");
    expect(request.locked).toMatchObject({ kept_part: card.kept, title: card.fill.title });
    expect((request.locked as { kept_part: Record<string, unknown> }).kept_part).not.toHaveProperty("left_colors");
    // (The layout fill's own pin is not sent: no kind was asked for.)
    expect(request.locked).not.toHaveProperty("back_face");
    expect(request.locked).not.toHaveProperty("color_identity");
    expect(request.locked).not.toHaveProperty("cost");
    // The whole card: two colours — the creator's single-select gold (M2) —
    // never the left part's black alone.
    expect(sent.color_identity).toEqual(["multicolor"]);
    expect(sent).toMatchObject({
      cost: "{1}{B}",
      frame_style: expect.objectContaining({ template: card.fill.frame_template, partColor: true, firstPartColor: ["black"] }),
      back_face: { title: card.kept.title, cost: card.kept.cost, rules_text: card.kept.rules_text, color_identity: card.kept.color_identity },
    });
    // Each part's colour verified on the frame, as the save gates it.
    const frameStyle = sent.frame_style as { template: string };
    expect(frameGateError(frameStyle.template, ["black"], new Set(VERIFIED_ALL))).toBeNull();
    expect(partColorGateError(frameStyle.template, card.kept.color_identity as unknown as ColorIdentity[], new Set(VERIFIED_ALL))).toBeNull();
  });

  it.each(KINDS)("%s — a Cost fill sends the kept right part with the card's whole colour pinned, and changes the left cost alone", async (kind) => {
    const card = CARDS[kind];
    const cost = kind === "room" ? "{2}{W}" : "{3}{R}";
    const { request, sent } = await plainFill(kind, ["cost"], { cost });
    // (The creator holds a two-colour card as its single-select gold.)
    expect(request.locked).toMatchObject({ kept_part: card.kept, color_identity: ["multicolor"] });
    expect(request.locked).not.toHaveProperty("cost");
    expect(sent.color_identity).toEqual(["multicolor"]);
    expect(sent.cost).toBe(cost);
    expect(sent).toMatchObject({
      frame_style: expect.objectContaining({ partColor: true, firstPartColor: card.fill.first_part_color }),
      back_face: { title: card.kept.title, cost: card.kept.cost, rules_text: card.kept.rules_text, color_identity: card.kept.color_identity },
    });
  });

  it("any other plain fill of a two-part card sends no kept part — its request is what it was", async () => {
    const { request } = await plainFill("split", ["rules_text"], { rules_text: "Emberlash deals 3 damage to any target." });
    expect(request.locked).not.toHaveProperty("kept_part");
  });

  it("…nor does a Colour fill of a one-part card", async () => {
    dialog.kind = "creature";
    jobs.fill = { art_url: ART, title: "Hearthwood Giant", cost: "{3}{G}", card_type: "creature", supertype: null, subtypes: ["Giant"], color_identity: ["green"], rules_text: "Reach", flavor_text: null, power: "4", toughness: "4", frame_template: "m15" };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED_ALL} />);
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    toast.success.mockClear();
    dialog.plain = true;
    dialog.want = ["color_identity", "cost"];
    jobs.fill = { cost: "{3}{R}", color_identity: ["red"] };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(jobs.posted[1]!.locked).not.toHaveProperty("kept_part");
  });

  it.each(KINDS)("%s — the look switched OFF, then a Colour fill: the save holds no first-half colour of the card before (#935's check)", async (kind) => {
    const card = CARDS[kind];
    dialog.kind = kind;
    jobs.fill = { art_url: ART, ...card.fill };
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED_ALL} />);
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    toast.success.mockClear();
    // The maker switches "Each part in its own colour" off — on the second
    // part's Identity tab.
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    await click(Array.from(rail.querySelectorAll("button")).find((b) => /^identity/i.test(b.textContent ?? ""))!);
    await click(screen.getByRole("tab", { name: /^(Right half|Aftermath half|Right door)/ }));
    const partColour = screen.getByRole("switch", { name: /each part in its own colour/i });
    expect(partColour.getAttribute("aria-checked")).toBe("true");
    await click(partColour);
    expect(partColour.getAttribute("aria-checked")).toBe("false");
    // A plain Colour + Cost fill designs the left part BLACK; the answer is
    // the server's own over the request the creator sent.
    dialog.plain = true;
    dialog.want = ["color_identity", "cost"];
    jobs.answer = (request) =>
      withKeptPartColours({ cost: "{1}{B}", color_identity: ["black"] }, request.locked as never, request.want as never, new Set(VERIFIED_ALL)) as Record<string, unknown>;
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // With the look off, the right part's colour row is not drawn and is not
    // sent: its colour is read from its cost and text alone.
    const kept = (jobs.posted.at(-1)!.locked as { kept_part: Record<string, unknown> }).kept_part;
    expect(kept).not.toHaveProperty("color_identity");
    expect(kept).not.toHaveProperty("part_color");
    const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await waitFor(() => expect(save().disabled).toBe(false));
    await click(save());
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const sent = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as Record<string, unknown>;
    expect(createCardSchema.safeParse(sent).success).toBe(true);
    expect(sent.cost).toBe("{1}{B}");
    expect(sent.color_identity).toEqual(["multicolor"]);
    // The red (white) first half the layout fill named is gone: it was the
    // left part BEFORE the fill.
    expect(sent.frame_style).toMatchObject({ partColor: false });
    expect(sent.frame_style).not.toHaveProperty("firstPartColor");
    expect(sent.back_face).toMatchObject({ title: card.kept.title, cost: card.kept.cost });
  });

  it("a Cost fill tells the designer the left part's own colours, from its cost as it stands", async () => {
    const { request } = await plainFill("room", ["cost"], { cost: "{2}{W}" });
    expect((request.locked as { kept_part: Record<string, unknown> }).kept_part).toMatchObject({ left_colors: ["white"] });
    // (Never on a Colour fill: the colour is what is designed.)
  });

  it("a plan that turned the look off (a colour short on the frame): the card's whole colour, each part's look off", async () => {
    const { sent } = await plainFill("split", ["color_identity", "cost"], {
      cost: "{1}{B}",
      color_identity: ["black", "blue", "multicolor"],
      part_color: false,
    });
    expect(sent.color_identity).toEqual(["multicolor"]);
    expect(sent.frame_style).toMatchObject({ partColor: false });
    expect(sent.frame_style).not.toHaveProperty("firstPartColor");
    expect(sent.back_face).toMatchObject({ title: "Frostbind", cost: "{1}{U}" });
  });
});
