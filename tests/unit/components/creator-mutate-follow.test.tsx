// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import type { GuestDraft } from "@/lib/creator/guest-draft";

// ---------------------------------------------------------------------------
// The mutate frame's follow (TODO 4.7's mutate; owner answers 2 and 7)
// through the REAL CardCreatorForm (#862's check, round 2):
//   • a card that ARRIVES with a frame keeps it — an import of a mutate
//     printing landing on main's M15 (the IKO showcase, Pip-Boy, the
//     inverted promo, Godzilla), the import chooser's explicit pick, a
//     restored guest draft, an AI fill (naming M15 or no frame): the
//     follow never moves it because its text opens with a Mutate line
//     (settleMutateFollow);
//   • a frame picked by hand sticks — Mutate picked, a line added and
//     cleared; Standard picked after the follow, the cost retyped;
//   • typing the cost or the reminder never flickers the frame (the follow
//     reads the keyword);
//   • an AI fill of the rules text moves nothing and ends nothing — a card
//     the follow put on the frame stays the follow's (#862 round 3); a Card
//     Idea's text follows as the maker's own typing does.
// The rule itself: tests/unit/creator/mutate-follow.test.ts.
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
const funnel = vi.hoisted(() => ({ trackFunnelEvent: vi.fn(), postFunnelEvent: vi.fn() }));
vi.mock("@/lib/analytics/funnel-client", () => funnel);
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
// The fill dialog: ONE button that asks for the fields the test set; the
// jobs API answers with the fill the test set (no generation is run).
const filler = vi.hoisted(() => ({ want: ["rules_text"] as string[], fill: {} as Record<string, unknown> }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: Record<string, unknown>) => void }) => (
    <button type="button" data-testid="run-fill" onClick={() => onGenerate({ want: filler.want })}>
      run fill
    </button>
  ),
}));
// The ideas dialog: ONE button that applies the idea the test set.
const ideas = vi.hoisted(() => ({ patch: {} as Record<string, unknown> }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: ({ onApply }: { onApply: (patch: Record<string, unknown>) => void }) => (
    <button type="button" data-testid="apply-idea" onClick={() => onApply(ideas.patch)}>
      apply idea
    </button>
  ),
}));
// Every frame the preview was handed, in order (the flicker test reads it).
const preview = vi.hoisted(() => ({ templates: [] as (string | undefined)[] }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { frameStyle?: { template?: string } }) => {
    preview.templates.push(props.frameStyle?.template);
    return <div data-testid="card-preview" />;
  },
}));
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
// A guest's kept card (TODO HM3): the REAL store over one in-memory record,
// as tests/unit/components/creator-guest-draft.test.tsx keeps it.
const kept = vi.hoisted(() => ({ draft: null as GuestDraft | null, rev: null as string | null }));
vi.mock("@/lib/creator/guest-draft", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/creator/guest-draft")>();
  const record = () => (kept.draft ? { ...kept.draft, v: real.GUEST_DRAFT_VERSION, savedAt: Date.now() - 1, rev: kept.rev } : null);
  const backend: import("@/lib/creator/guest-draft").GuestDraftBackend = {
    keepsPictures: true,
    get: async () => record(),
    update: async (decide) => {
      const next = decide(record());
      if (next === "delete") {
        kept.draft = null;
        kept.rev = null;
      } else if (next) {
        const { rev, ...rest } = next;
        kept.draft = { values: rest.values, pictures: rest.pictures, tags: rest.tags, base: rest.base, claimedBy: rest.claimedBy };
        kept.rev = rev ?? null;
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
import { MUTATE_REMINDER } from "@/lib/cards/mutate";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import mutateFixture from "../scryfall/fixtures/mutate-printings.json";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const VERIFIED = ["m15", "m15mutate", "m15artifact", "m15land", "extendedart", "m15borderless"].flatMap((t) => KEYS.map((k) => frameComboKey(t as never, k)));
const WITHOUT_MUTATE = VERIFIED.filter((key) => !key.startsWith("m15mutate/"));
const MUTATE = (mutateFixture as unknown as { printings: Record<string, unknown> }).printings;
const LINE = `Mutate {2}{G} ${MUTATE_REMINDER}`;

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

beforeEach(() => {
  window.history.replaceState({}, "", "/create");
  kept.draft = null;
  kept.rev = null;
  preview.templates = [];
  filler.want = ["rules_text"];
  filler.fill = {};
  try {
    window.sessionStorage.clear();
  } catch {
    // no session storage here
  }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/ai/jobs") return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      if (String(url).startsWith("/api/ai/jobs/job-1/step")) {
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill: filler.fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "card-1", slug: "saved" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions), ...Object.values(funnel)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const STEPS = [/^card/i, /^identity/i, /^text/i, /^publish/i];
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
async function chip(group: string, label: RegExp) {
  const el = await reach(() => {
    const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
    return (Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined) ?? null;
  }, `${group} ${label}`);
  await click(el);
}
const variation = (label: RegExp) => chip("Frame variations", label);
async function setArt() {
  await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
}
/** The rules editor typed into as a maker types (one value per call). */
async function typeRules(value: string, { blur = true }: { blur?: boolean } = {}) {
  const el = await reach(() => document.querySelector<HTMLElement>('[data-field="rules_text"]'), "rules editor");
  await act(async () => {
    while (el.firstChild) el.removeChild(el.firstChild);
    value.split("\n").forEach((line, i) => {
      if (i > 0) {
        const br = document.createElement("br");
        br.setAttribute("data-br", "");
        el.appendChild(br);
      }
      el.appendChild(document.createTextNode(line));
    });
    fireEvent.input(el);
    if (blur) fireEvent.blur(el);
  });
}
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
async function savedTemplate(): Promise<string | undefined> {
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  await click(saveButton());
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
  const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as { frame_style?: { template?: string } };
  return payload.frame_style?.template;
}
async function newGreenCreature(props: Partial<FormProps> = {}) {
  renderForm(props);
  await chip("Color identity", /^green/i);
  await type("title", "Gemrazer");
  await setArt();
}

/** The import of one fixture printing as the dialog hands it (its patch
 *  finalized on the verified list; `frameChoice` the chooser's pick). */
async function importPrinting(key: string, frameChoice?: string) {
  const printing = scryfallCardSchema.parse(MUTATE[key]);
  const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), new Set(VERIFIED));
  importer.payload = {
    patch: JSON.parse(JSON.stringify(patch)),
    ...(frameChoice ? { frameChoice: { template: frameChoice } } : {}),
    importedArtUrl: null,
    source: { name: printing.name, scryfallUri: null },
  };
  await click(await reach(() => document.querySelector("[data-testid='import-apply']"), "import"));
  return patch.frame_template;
}

describe("a card that arrives with a frame keeps it (owner answer 7)", () => {
  for (const key of ["iko-280", "pip-351", "prm-80961", "iko-370"]) {
    it(`${key}: an import that keeps main's M15 landing saves on M15, the mutate frame verified`, async () => {
      renderForm();
      expect(await importPrinting(key)).toBe("m15");
      await setArt();
      expect(await savedTemplate()).toBe("m15");
    });
  }

  it("(the 2020 design, verified: the import's own landing, the mutate frame)", async () => {
    renderForm();
    expect(await importPrinting("iko-155")).toBe("m15mutate");
    await setArt();
    expect(await savedTemplate()).toBe("m15mutate");
  });

  it("the import chooser's explicit M15 for the 2020 design stays M15 — and the cost retyped later never moves it", async () => {
    renderForm();
    await importPrinting("iko-155", "m15");
    await setArt();
    // The chooser's pick ends the follow for the card.
    await typeRules("Reach");
    await typeRules(`${LINE}\nReach`);
    expect(await savedTemplate()).toBe("m15");
  });

  it("a restored guest draft whose card is on M15 with a Mutate line stays on M15", async () => {
    // The guest made it where the mutate frame isn't verified.
    render(<CardCreatorForm mode="create" userId={null} gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={WITHOUT_MUTATE} guestDraft="guest" />);
    await chip("Color identity", /^green/i);
    await type("title", "Gemrazer");
    await typeRules(`${LINE}\nReach`);
    await waitFor(() => expect(kept.draft?.values.rules_text).toContain("Mutate {2}{G}"), { timeout: 3000 });
    expect(kept.draft?.values.frame_style?.template).toBe("m15");
    cleanup();
    renderForm({ guestDraft: "restore" });
    const title = await reach(() => document.querySelector<HTMLInputElement>("[name='title']"), "title");
    await waitFor(() => expect(title.value).toBe("Gemrazer"));
    await setArt();
    expect(await savedTemplate()).toBe("m15");
  });

  it("an AI fill that names M15 and writes a Mutate line stays on M15", async () => {
    await newGreenCreature();
    filler.want = ["card_type", "rules_text"];
    filler.fill = { card_type: "creature", subtypes: ["Beast"], frame_template: "m15", rules_text: `${LINE}\nReach` };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(await savedTemplate()).toBe("m15");
  });

  it("an AI fill that names no frame and writes a Mutate line leaves the frame as it found it (a fill of the rules text moves nothing)", async () => {
    await newGreenCreature();
    filler.fill = { rules_text: `${LINE}\nReach` };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(await savedTemplate()).toBe("m15");
  });

  it("an AI fill that names the mutate frame (the frame's AI PR: Mutate picked, or a Surprise-me design's follow) lands there and keeps it — its Mutate line deleted later moves nothing", async () => {
    await newGreenCreature();
    filler.want = ["card_type", "rules_text"];
    filler.fill = { card_type: "creature", subtypes: ["Beast"], frame_template: "m15mutate", rules_text: `${LINE}\nReach` };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // (A new green creature starts on M15, and "Reach" alone moves nothing
    // onto the frame: the save on it is the fill's frame, kept.)
    await typeRules("Reach");
    expect(await savedTemplate()).toBe("m15mutate");
  });
});

describe("the follow, and a hand pick that ends it (owner answer 2)", () => {
  it("(a NEW creature's Mutate line moves it onto the mutate frame)", async () => {
    await newGreenCreature();
    await typeRules(`${LINE}\nReach`);
    expect(await savedTemplate()).toBe("m15mutate");
  });

  it("a colourless creature with no Artifact word: the Mutate line moves nothing — the frame's `c` is the artifact frame (owner 2026-12-09); the save's gate agrees", async () => {
    renderForm();
    await chip("Color identity", /^colorless/i);
    await type("title", "Gemrazer");
    await setArt();
    await typeRules(`Mutate {3} ${MUTATE_REMINDER}\nReach`);
    expect(await savedTemplate()).toBe("m15");
  });

  it("Mutate picked by hand, a line added and cleared: the pick sticks", async () => {
    await newGreenCreature();
    await variation(/^Mutate/);
    await typeRules(`${LINE}\nReach`);
    await typeRules("Reach");
    expect(await savedTemplate()).toBe("m15mutate");
  });

  it("Standard picked after the follow, the cost retyped (the line breaks for a moment): the pick sticks", async () => {
    await newGreenCreature();
    await typeRules(`${LINE}\nReach`);
    await variation(/^StandardThe plain/);
    await typeRules(`${LINE.replace("{2}", "")}\nReach`);
    await typeRules(`${LINE.replace("{2}", "{}")}\nReach`);
    await typeRules(`${LINE.replace("{2}", "{3}")}\nReach`);
    expect(await savedTemplate()).toBe("m15");
  });

  it("typing the cost and the reminder by hand never flickers the frame", async () => {
    await newGreenCreature();
    const typing = [
      "Mutate",
      "Mutate {",
      "Mutate {2",
      "Mutate {2}{G}",
      "Mutate {2}{G} (If you cast",
      "Mutate {2}{G} (If you cast this spell for its mutate cost, put it over or under target non-",
      LINE,
      `${LINE}\nReach`,
    ];
    for (const value of typing) await typeRules(value, { blur: false });
    const after = preview.templates.slice(preview.templates.indexOf("m15mutate"));
    expect(after.length).toBeGreaterThan(0);
    expect(after.filter((template) => template !== "m15mutate")).toEqual([]);
    expect(await savedTemplate()).toBe("m15mutate");
  });
});

describe("ideas and fills (#862 round 3)", () => {
  it("an AI rules fill leaves the follow's frame the follow's: the Mutate line deleted later takes the card back to M15", async () => {
    await newGreenCreature();
    await typeRules(`${LINE}\nReach`);
    // The fill as the server merges it: the card's own line, the box under it.
    filler.fill = { rules_text: `${LINE}\nTrample` };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await typeRules("Trample");
    expect(await savedTemplate()).toBe("m15");
  });

  it("a Card Idea whose text opens with a Mutate line moves a new creature onto the frame — the maker's accepted text follows", async () => {
    await newGreenCreature();
    ideas.patch = { title: "Gemrazer", card_type: "creature", subtypes_text: "Beast", color_identity: ["green"], rules_text: `${LINE}\nReach`, power: "4", toughness: "4" };
    await click(screen.getByTestId("apply-idea"));
    expect(await savedTemplate()).toBe("m15mutate");
  });

  it("…where the mutate frame is verified in the card's colour (else M15)", async () => {
    await newGreenCreature({ verifiedFrameKeys: WITHOUT_MUTATE });
    ideas.patch = { title: "Gemrazer", card_type: "creature", subtypes_text: "Beast", color_identity: ["green"], rules_text: `${LINE}\nReach`, power: "4", toughness: "4" };
    await click(screen.getByTestId("apply-idea"));
    expect(await savedTemplate()).toBe("m15");
  });
});
