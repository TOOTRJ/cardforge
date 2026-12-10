// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { createCardSchema } from "@/lib/validation/card";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse, its AI PR — the AI dialog's Fuse frame through the REAL
// CardCreatorForm: the fill the job hands back is poured into the creator's
// own paths and saved as a card made by hand is.
//   • a fill the server landed on the dress stays on it — each half in its
//     own colour, judged in the FIRST half's colour (the save's gate), so the
//     dress's gold master need not be ticked;
//   • a fill the server landed on split (owner Q12 (a)) stays on split on a
//     card that wore the dress — the creator never re-dresses it — and the
//     maker is told why;
//   • a fill of the rules text on the dress sends the half's text as
//     `fuse_text` (the server keeps its Fuse line).
// The dialog is a stand-in; the jobs API a stubbed fetch handing back the
// fill a step hands (tests/unit/ai/fuse-jobs.test.ts holds the job to it).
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
const dialog = vi.hoisted(() => ({ want: null as string[] | null, frame: "fuse" as string, kind: "split" as string }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: Record<string, unknown>) => void }) => (
    <button
      type="button"
      data-testid="run-fill"
      onClick={() => {
        const want = dialog.want ?? EVERY_FIELD;
        onGenerate({ want, ...(want.includes("card_type") ? { design_kind: dialog.kind, frame: dialog.frame } : {}) });
      }}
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
/** The base frames in every colour, the dress in red and white ONLY — its
 *  gold master unticked. */
const VERIFIED = [
  ...["m15", "m15artifact", "m15land", "split"].flatMap((t) => COLOURS.map((k) => frameComboKey(t, k))),
  frameComboKey("fuse", "r"),
  frameComboKey("fuse", "w"),
];
const ART = `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png`;
const half = (effect: string) => `${effect}\n${FUSE_LINE_TEXT}`;

const jobs = { posted: [] as Record<string, unknown>[], fill: {} as Record<string, unknown> };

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
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill: jobs.fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "card-1", slug: "made" });
});
afterEach(() => {
  dialog.want = null;
  dialog.frame = "fuse";
  dialog.kind = "split";
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

/** The fill a step hands back for a fuse design on the dress. */
const FUSE_FILL = {
  art_url: ART,
  artist_credit: "Tester",
  deck_id: null,
  rarity: "uncommon",
  title: "Kindle",
  cost: "{1}{R}",
  card_type: "instant",
  supertype: null,
  subtypes: [],
  color_identity: ["red", "white", "multicolor"],
  rules_text: half("Kindle deals 3 damage to any target."),
  flavor_text: null,
  power: null,
  toughness: null,
  frame_template: "fuse",
  back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Quench", cost: "{W}", rules_text: half("You gain 4 life."), color_identity: ["white"], art_url: ART },
  part_color: true,
  first_part_color: ["red"],
};

async function run(fill: Record<string, unknown>) {
  jobs.fill = fill;
  toast.success.mockClear();
  await click(screen.getByTestId("run-fill"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
}

async function save() {
  actions.createCardAction.mockClear();
  const button = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
  await waitFor(() => expect(button().disabled).toBe(false));
  await click(button());
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
  const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as Record<string, unknown>;
  expect(createCardSchema.safeParse(payload).success).toBe(true);
  return payload;
}

const renderForm = (verified: string[] = VERIFIED) =>
  render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={verified} />);

describe("the AI dialog's Fuse frame in the creator (TODO 4.7's fuse)", () => {
  it("a fill on the dress lands there — each half in its own colour, the gold master unticked — and saves as the creator saves one", async () => {
    renderForm();
    await run(FUSE_FILL);
    expect(jobs.posted[0]).toMatchObject({ kind: "card_fill", design_kind: "split", frame: "fuse" });
    expect(toast.info).not.toHaveBeenCalled();
    const sent = await save();
    expect(sent).toMatchObject({
      card_type: "instant",
      color_identity: ["multicolor"],
      rules_text: half("Kindle deals 3 damage to any target."),
      frame_style: expect.objectContaining({ template: "fuse", partColor: true, firstPartColor: ["red"] }),
      back_face: { title: "Quench", cost: "{W}", rules_text: half("You gain 4 life."), color_identity: ["white"], art_url: ART },
    });
  });

  it("a card on the dress whose next fill the server landed on split stays on split — never re-dressed — and the maker is told why", async () => {
    renderForm();
    await run(FUSE_FILL);
    dialog.frame = "random";
    const notice = "The Fuse frame isn't published in blue yet, so it's on Split, its Fuse line printed in each half's box.";
    await run({
      ...FUSE_FILL,
      title: "Drown",
      cost: "{1}{U}",
      color_identity: ["blue", "white", "multicolor"],
      frame_template: "split",
      frame_notice: notice,
      first_part_color: ["blue"],
    });
    // The plan was asked to keep the dress (the card's skin).
    expect(jobs.posted[1]).toMatchObject({ design_kind: "split", frame: "random", layout_skin: "fuse" });
    expect(toast.success).toHaveBeenLastCalledWith(expect.any(String), { description: notice });
    const sent = await save();
    expect(sent.frame_style).toMatchObject({ template: "split" });
    expect(sent.rules_text).toBe(half("Kindle deals 3 damage to any target."));
  });

  it("a fill of the rules text on the dress sends the half's text as fuse_text — the server's merge is what lands", async () => {
    renderForm();
    await run(FUSE_FILL);
    dialog.want = ["rules_text"];
    await run({ rules_text: half("Kindle deals 5 damage to target creature.") });
    expect(jobs.posted[1]).not.toHaveProperty("design_kind");
    expect((jobs.posted[1]!.locked as Record<string, unknown>).fuse_text).toBe(half("Kindle deals 3 damage to any target."));
    const sent = await save();
    expect(sent.rules_text).toBe(half("Kindle deals 5 damage to target creature."));
    expect(sent.frame_style).toMatchObject({ template: "fuse" });
  });

  // The #899 check, F7: a Split pick on a card wearing the dress is split's
  // design — no Fuse line in either half — and the plan lands it on split;
  // the creator never re-dresses it onto the dress (an empty bar).
  it("a Split pick on a card on the dress — no Fuse line in either half — stays on split, never re-dressed onto an empty bar", async () => {
    renderForm();
    await run(FUSE_FILL);
    dialog.frame = "split";
    await run({
      ...FUSE_FILL,
      title: "Flare",
      rules_text: "Flare deals 2 damage to any target.",
      frame_template: "split",
      back_face: { ...FUSE_FILL.back_face, title: "Mend", rules_text: "You gain 3 life." },
    });
    expect(jobs.posted[1]).toMatchObject({ design_kind: "split", frame: "split", layout_skin: "fuse" });
    const sent = await save();
    expect(sent.frame_style).toMatchObject({ template: "split" });
    expect(sent.rules_text).toBe("Flare deals 2 damage to any target.");
  });
});

// The #899 check, F1: a seam skin the plan judged part by part is never
// re-tried in the creator — the MH2 sketch aftermath verified in red alone,
// a {1}{R} // {W} fill the plan put on aftermath stays there (the save's
// second-part gate would refuse the white half on the sketch).
describe("a seam skin the plan fell back from stays the plan's answer (the #899 check, F1)", () => {
  const SKETCH = [...VERIFIED, ...COLOURS.map((k) => frameComboKey("aftermath", k)), frameComboKey("mh2sketchaftermath", "r")];
  const RED_AFTERMATH = {
    art_url: ART,
    artist_credit: "Tester",
    deck_id: null,
    rarity: "uncommon",
    title: "Cleave",
    cost: "{2}{R}",
    card_type: "sorcery",
    supertype: null,
    subtypes: [],
    color_identity: ["red"],
    rules_text: "Cleave deals 4 damage to target creature.",
    flavor_text: null,
    power: null,
    toughness: null,
    frame_template: "mh2sketchaftermath",
    back_face: {
      card_type: "sorcery",
      supertype: null,
      subtypes: [],
      title: "Cinderfall",
      cost: "{3}{R}",
      rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCinderfall deals 2 damage to each creature.",
      color_identity: ["red"],
      art_url: ART,
    },
    part_color: true,
  };

  it("a red // white fill the plan put on aftermath — the card on the sketch before — saves on aftermath, each half in its own colour", async () => {
    dialog.kind = "aftermath";
    dialog.frame = "random";
    renderForm(SKETCH);
    await run(RED_AFTERMATH);
    // (The card wears the sketch: the next request names it as its skin.)
    await run({
      ...RED_AFTERMATH,
      title: "Sunder",
      color_identity: ["red", "white", "multicolor"],
      frame_template: "aftermath",
      back_face: { ...RED_AFTERMATH.back_face, title: "Restore", cost: "{3}{W}", rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nYou gain 5 life.", color_identity: ["white"] },
      first_part_color: ["red"],
    });
    expect(jobs.posted[1]).toMatchObject({ design_kind: "aftermath", layout_skin: "mh2sketchaftermath" });
    const sent = await save();
    expect(sent.frame_style).toMatchObject({ template: "aftermath", partColor: true, firstPartColor: ["red"] });
    expect(sent.back_face).toMatchObject({ title: "Restore", color_identity: ["white"] });
  });
});
