import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import printings from "../scryfall/fixtures/import-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// WHAT THE AI JOBS SAVE, pinned to origin/main (TODO 4.27a, PR 3).
//
// PR 3 taught the design engine, the per-field fill and the job saves about
// Spacecraft and Planets. Every OTHER card must leave those paths exactly as
// it did: this file drives the real jobs (plan and step) over a matrix of
// cards that are not station cards and compares, byte for byte, what
// createCardAction is handed, what the fill hands the creator, the plan a
// job stores and the credits it reserves with `fixtures/job-payloads-main.json`
// — recorded by this same file on `origin/main`'s lib/ (re-recorded on a53e4b51 after #556 reordered the random frame pool: only `lastFrame` of the random-frame cases moved; the three "station ·" fills ADDED on 97481a22's lib/ — main after #557 — when a fill whose empty tier comes back empty began to be refused, every existing entry unchanged; the land card's random-frame `lastFrame` moved to `expeditionlandbfz` with TODO 4.11 wave 1 — a new template at the land pool's end, every combo ticked here — and the nine random-frame `lastFrame`s that were `fullart` moved to `dndsourcebook` with TODO 4.11 wave 2, the same way: a new showcase right after it in the pool, reached only because every combo is ticked here — and those nine then moved on to `dossier` with the MKM dossier (TODO 4.11 wave 2), the next showcase in the pool, for the same reason — and on to `stainedglass` with the Dominaria United Stained Glass, the next one after it — and on to `tardis` with the Doctor Who TARDIS (TODO 4.11 wave 2), the next one after that — and on to `breakingnews` with OTJ's Breaking News, and eight of them (not the Treasure token: the frame dresses no token) on to `doublefeature` with the Innistrad: Double Feature frame (TODO 5.9), the next ones after it — and those eight on to the MH2 sketch showcase (TODO 4.67), the next after that: `mh2sketch` for the creature, creature-with-no-frame and instant cases, its artifact dress `mh2sketchartifact` for the five artifact ones; nothing else), which is
// why it imports nothing PR 3 added.
//
// `JOB_PAYLOADS_UPDATE=1` rewrites the fixture. Do that only with the
// reason in the PR: a changed payload is changed saved data.
//
// Stubbed: Supabase, the ledger helpers (the REAL credit wrapper runs over
// them), the model (`ai` generateObject — no generation is run), the image
// generators, the Scryfall client and the two card actions (captured).
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const SOURCE_ID = "22222222-2222-4222-8222-222222222222";

const s = vi.hoisted(() => ({
  verified: [] as string[],
  printing: null as unknown,
  source: null as unknown,
  created: [] as Record<string, unknown>[],
  patched: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  spend: vi.fn(),
  refund: vi.fn(),
  job: null as unknown as Record<string, unknown>,
  stepKey: "card:0",
  /** The model's answers, one per generateObject call. */
  answers: [] as unknown[][],
  prompts: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: async () => ({ id: USER }),
  getCurrentProfile: async () => ({ display_name: "Tester", username: "tester", is_admin: false }),
  createClient: async () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        update: () => chain,
        insert: (row: Record<string, unknown>) => {
          s.inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "job-1", ...row }, error: null }) }) };
        },
        maybeSingle: async () =>
          table === "ai_generation_jobs"
            ? { data: s.job, error: null }
            : { data: { id: "33333333-3333-4333-8333-333333333333" }, error: null },
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "claim_job_step") return { data: { job: s.job, step_key: s.stepKey }, error: null };
      if (name === "patch_job_step") {
        s.patched.push(args.p_patch as Record<string, unknown>);
        return { data: s.job, error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  }),
}));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => s.verified }));
vi.mock("@/lib/cards/capacity", () => ({ getCardCapacity: async () => null }));
vi.mock("@/lib/scryfall/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scryfall/client")>()),
  getCardById: async () => s.printing,
}));
vi.mock("@/lib/cards/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cards/queries")>()),
  getCardById: async () => s.source,
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: async (args: { prompt: string }) => {
    // The design-variety lines (lib/ai/design-variety.ts, 2026-10-28: a
    // fresh spark and the user's recent titles, so two runs never send the
    // same prompt) are left out of the pin ON PURPOSE — they are random by
    // design and tested in design-variety.test.ts. Everything else in the
    // prompt, and everything the jobs save, is still main's byte for byte.
    s.prompts.push(
      args.prompt
        .split("\n")
        .filter((line) => !line.startsWith("Fresh design #") && !line.startsWith("This user already received"))
        .join("\n"),
    );
    return { object: { cards: s.answers.shift() ?? [] } };
  },
}));
vi.mock("@/lib/ai/provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/provider")>()),
  designModel: () => "test/design",
  judgeModel: () => "test/judge",
}));
vi.mock("@/lib/ai/remix", () => ({
  generateRemixIdentity: async (input: { secondHalf?: unknown }) => ({
    title: "Remixed Name",
    flavor_text: "New flavour.",
    art_instruction: "A painted scene.",
    ...(input.secondHalf ? { second_title: "Remixed Page", second_flavor_text: null, second_art_instruction: "The other side." } : {}),
  }),
}));
vi.mock("@/lib/ai/image-gen", async (importOriginal) => {
  const image = async () => ({ ok: true, bytes: new Uint8Array([1, 2, 3]), contentType: "image/png" });
  return {
    ...(await importOriginal<typeof import("@/lib/ai/image-gen")>()),
    generatePlainImage: image,
    generateImageWithFallbacks: image,
    restyleImage: image,
  };
});
vi.mock("@/lib/ai/random-art", () => ({
  persistGeneratedArt: async () => ({
    ok: true,
    publicUrl: `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png`,
  }),
}));
vi.mock("@/lib/ai/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/rate-limit")>()),
  logAiCall: async () => undefined,
  spendCredits: s.spend,
  refundCredits: s.refund,
}));
vi.mock("@/lib/cards/actions", () => ({
  createCardAction: async (payload: Record<string, unknown>) => {
    s.created.push(payload);
    return { ok: true, cardId: "card-1", slug: "made" };
  },
  updateCardAction: async () => ({ ok: true }),
}));

import { createCardFillJob, createCardGenerationJob, runNextJobStep } from "@/lib/ai/generation-jobs";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { LAYOUT_DESIGNS, WANT_ALL } from "./fixtures/layout-designs";
import { DFC_DESIGNS, DFC_FRONT } from "./fixtures/dfc-designs";

const FIXTURE = join(process.cwd(), "tests/unit/ai/fixtures/job-payloads-main.json");
const UPDATE = process.env.JOB_PAYLOADS_UPDATE === "1";
const recorded: Record<string, unknown> = existsSync(FIXTURE) ? (JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, unknown>) : {};
const fresh: Record<string, unknown> = {};

/** The records this branch changes on purpose, as main's record → the
 *  new one. TODO 4.26: a split printing's halves each print their own
 *  colour — Fire // Ice (DMR #215) saves Ice's blue as its second half's
 *  colour and Fire's red as its FIRST half's frame colour
 *  (frame_style.firstPartColor). Its `color_identity` is main's — the
 *  whole card's, "multicolor" — since owner decision M2 (2026-10-22: the
 *  first cut saved Fire's red there, which reverted). */
const isPlanRecord = (record: unknown) =>
  typeof record === "object" && record !== null && "plan" in record && "steps" in record && "kind" in record;

const MEANT_CHANGES: Record<string, (record: unknown) => unknown> = {
  "remix printing · dmr-215": (record) => {
    const saved = (record as { saved: Record<string, unknown> }).saved;
    (saved.frame_style as Record<string, unknown>).firstPartColor = ["red"];
    (saved.back_face as Record<string, unknown>).color_identity = ["blue"];
    return record;
  },
  // TODO 4.26, the adventure's page (feat/adventure-part-colours): an
  // adventure printing names its spell's colour from the spell's cost, as a
  // Prepare / split printing does — Bonecrusher Giant's Stomp {1}{R} red.
  // The page draws only where it differs from the creature's (here it
  // doesn't: the bake is unchanged).
  "remix printing · eld-115": (record) => {
    const saved = (record as { saved: Record<string, unknown> }).saved;
    (saved.back_face as Record<string, unknown>).color_identity = ["red"];
    return record;
  },
  // fix(ai), a token's random frame (owner 2026-11-25): a RANDOM frame for
  // an AI token is one of the token designs (resolveGeneratedFrame). The
  // pool's first was one already (m15tokenartifacttext, the plan's frame,
  // unchanged); its LAST was the showcase at the pool's end — reached only
  // because every combo is ticked here — and is now the full-art design's
  // text-box height in the Artifact dress. Nothing else moves (the plan
  // record's step labels as every plan record's).
  "card plan · token (Treasure)": (record) => {
    (record as { lastFrame?: unknown }).lastFrame = "m20tokenartifacttext";
    return labelsWaitForTheStep(record);
  },
  // feat(frames), the extended-art planeswalker (TODO 4.5b b2) and the Tarkir
  // ghostfire walker (TODO 4.5b b3): new walker templates at the END of the
  // walker kind's random pool, as the borderless walker is in it. The pool's
  // first (the plan's frame) is main's; its LAST — reached only because every
  // combo is ticked here — moves from m15borderlesspw to the newest of them.
  // On a database that hasn't ticked them (production today) they are never
  // drawn. Nothing else moves.
  "card plan · planeswalker": (record) => {
    (record as { lastFrame?: unknown }).lastFrame = "tarkirghostfirepw";
    return labelsWaitForTheStep(record);
  },
  // feat(ai), the page kinds keep EACH PART's colour (owner 2026-12-06,
  // from #878's Q1): an adventure's and a Prepare card's designer is told
  // the card is its CREATURE's colour and the spell's page its own, in place
  // of M2's "covers BOTH parts" (split / aftermath / flip keep it). The
  // fixtures' designs are one colour, so the plan's fields, frame and
  // credits are main's — only that sentence of the design prompt moves.
  "layout fill plan · adventure": (record) => labelsWaitForTheStep(withPageKindColourRule(record)),
  "layout fill plan · prepare": (record) => labelsWaitForTheStep(withPageKindColourRule(record)),
};

/** main's two-part colour sentence → the page kinds' (PAGE_KIND_COLOR_RULE,
 *  spelled out: this file imports nothing the change added). */
function withPageKindColourRule(record: unknown): unknown {
  const row = record as { prompts: string[] };
  const M2 = "color_identity covers BOTH parts' mana symbols (the whole card).";
  const PAGE =
    "color_identity is the CREATURE's color: the mana symbols of the first part's own cost and rules text, never the spell's. The spell on its page is printed in its own color — its mana cost's — whether or not that is the creature's.";
  expect(row.prompts.every((prompt) => prompt.split(M2).length === 2)).toBe(true);
  row.prompts = row.prompts.map((prompt) => prompt.replace(M2, PAGE));
  return record;
}

/** fix(ai), the job's text waits for its paid step (lib/ai/job-privacy.ts,
 *  migration 0163): a single-card or fill job's step is stored under a
 *  placeholder label and the plan keeps the designed one in `step_labels`
 *  — every stored plan record, laid over main's; the plan's fields, the
 *  frame and the steps' keys stay main's. */
function labelsWaitForTheStep(record: unknown): unknown {
  const row = record as { kind?: unknown; plan?: Record<string, unknown>; steps?: Array<Record<string, unknown>> };
  if ((row.kind !== "card" && row.kind !== "card_fill") || !row.plan || !Array.isArray(row.steps)) return record;
  row.plan.step_labels = Object.fromEntries(row.steps.map((step) => [step.key, step.label]));
  for (const step of row.steps) step.label = step.key === "fill:1" ? "Back face" : "Your card";
  return record;
}

/** fix(ai) #722, PAINT FIRST (owner 2026-11-02): a single-card or deck card
 *  step paints its picture BEFORE the card exists and creates the card WITH
 *  it in one insert, so a refunded paint never leaves the plan's text in a
 *  row. The create payload gains exactly the three keys main's
 *  paintAndPublishCard wrote in its follow-up update — the stored art, its
 *  automatic fit (fitArtToWindow) and public — and nothing else: every text
 *  field is main's, byte for byte. Laid over main's record (not re-recorded). */
const PAINTED_FIRST = {
  art_url: `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png`,
  art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
  visibility: "public",
};
function paintedFirst(record: unknown): unknown {
  const row = record as { saved?: Record<string, unknown> | null };
  if (row.saved) Object.assign(row.saved, PAINTED_FIRST);
  return record;
}
const isCardStepRecord = (name: string) => name.startsWith("card step · ") || name.startsWith("deck step · ");

/** Compare with main's record (or record it). JSON round-trip: what a
 *  payload is on the wire — an `undefined` key is no key. */
function pinned(name: string, value: unknown) {
  const wire = JSON.parse(JSON.stringify(value)) as unknown;
  fresh[name] = wire;
  if (UPDATE) return;
  expect(recorded, `no record for "${name}" — run with JOB_PAYLOADS_UPDATE=1 on main's lib/`).toHaveProperty([name]);
  const changed =
    MEANT_CHANGES[name] ??
    (isPlanRecord(recorded[name]) ? labelsWaitForTheStep : isCardStepRecord(name) ? paintedFirst : undefined);
  if (changed) {
    // A change this branch MEANS, laid over main's record (equal, not
    // byte for byte: the keys it adds land where the wire puts them).
    expect(wire, name).toEqual(changed(structuredClone(recorded[name])));
    return;
  }
  expect(wire, name).toEqual(recorded[name]);
  // …and not merely equal: the same keys in the same order, the same bytes.
  expect(JSON.stringify(wire), name).toBe(JSON.stringify(recorded[name]));
}

/** Every template in every colour ticked — station frames included, so a
 *  card that is no station card is shown never to be drawn onto one. */
const EVERY = FRAME_TEMPLATE_VALUES.flatMap((template) => ["w", "u", "b", "r", "g", "c", "m"].map((colour) => frameComboKey(template as FrameTemplate, colour)));

const designed = (over: Record<string, unknown> = {}) => ({
  title: "Emberwake Tyrant",
  cost: "{3}{R}{R}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Dragon"],
  rarity: "rare",
  color_identity: ["red"],
  rules_text: "Flying, haste\nWhenever Emberwake Tyrant attacks, it deals 2 damage to each player.",
  flavor_text: "Its allies learned to fly behind it.",
  power: "4",
  toughness: "4",
  loyalty: null,
  defense: null,
  art_prompt: "A crimson dragon over a caldera at dawn.",
  ...over,
});

/** A Spacecraft the model designs, for the station fills that are not
 *  refused (the text spelled out: this file imports nothing PR 3 added). */
const SHIP_LINE =
  "Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 9+.)";
const SHIP = designed({
  title: "Halcyon Driftbarge",
  cost: "{2}{U}",
  card_type: "artifact",
  subtypes: ["Spacecraft"],
  color_identity: ["blue"],
  rules_text: `Rewritten top.\n${SHIP_LINE}\n2+ | Whenever you cast an artifact spell, scry 1.\n9+ | Flying, vigilance`,
  flavor_text: "It drifts where the light is coldest.",
  power: "4",
  toughness: "5",
  art_prompt: "A teal barge drifting above a ringed planet, cold starlight.",
});
const SHIP_LOCKED = { title: "Halcyon Driftbarge", card_type: "artifact", subtypes: ["Spacecraft"], color_identity: ["blue"], power: "4", toughness: "5" };

/** Cards that are NOT station cards — among them the ones nearest to one. */
const CARDS: Record<string, { card: ReturnType<typeof designed>; frame: string | null }> = {
  creature: { card: designed(), frame: "m15" },
  "creature, no frame": { card: designed(), frame: null },
  instant: { card: designed({ title: "Riptide Calculus", cost: "{1}{U}{U}", card_type: "instant", subtypes: [], color_identity: ["blue"], rules_text: "Counter target spell unless its controller pays {2}. Draw a card.", power: null, toughness: null }), frame: "m15" },
  "artifact (Equipment)": { card: designed({ title: "Gearwright's Maul", cost: "{2}", card_type: "artifact", subtypes: ["Equipment"], color_identity: ["colorless"], rules_text: "Equipped creature gets +2/+1.\nEquip {2}", flavor_text: null, power: null, toughness: null }), frame: "m15artifact" },
  "artifact (Vehicle, on its frame)": { card: designed({ title: "Skiff of Nine Lanterns", cost: "{3}", card_type: "artifact", subtypes: ["Vehicle"], color_identity: ["colorless"], rules_text: "Flying\nCrew 2", flavor_text: null, power: "3", toughness: "3" }), frame: "m15vehicle" },
  // A plain artifact whose TEXT has tier-looking lines: not a Spacecraft.
  "artifact with 'N+ |' lines": { card: designed({ title: "Counting Engine", cost: "{4}", card_type: "artifact", subtypes: [], color_identity: ["colorless"], rules_text: "Station\n3+ | {T}: Draw a card.\n8+ | {T}: Draw two cards.", flavor_text: null, power: null, toughness: null }), frame: "m15artifact" },
  // A CREATURE that says Spacecraft: the station frame dresses artifacts.
  "creature that says Spacecraft": { card: designed({ title: "Living Hull", cost: "{4}", supertype: "Artifact", subtypes: ["Spacecraft"], color_identity: ["colorless"], rules_text: "Flying", power: "3", toughness: "3" }), frame: "m15artifact" },
  land: { card: designed({ title: "Cinderfall Reach", cost: "—", card_type: "land", subtypes: [], color_identity: ["red"], rules_text: "{T}: Add {R}.", flavor_text: null, power: null, toughness: null }), frame: "m15land" },
  planeswalker: { card: designed({ title: "Veyra, Tide Oracle", cost: "{2}{U}{U}", card_type: "planeswalker", supertype: "Legendary", subtypes: ["Veyra"], color_identity: ["blue"], rules_text: "+1: Draw a card.\n-3: Return target creature to its owner's hand.", flavor_text: null, power: null, toughness: null, loyalty: "4" }), frame: "m15pw" },
  "token (Treasure)": { card: designed({ title: "Treasure", cost: "—", card_type: "token", supertype: "Artifact", subtypes: ["Treasure"], color_identity: ["colorless"], rules_text: "{T}, Sacrifice this artifact: Add one mana of any color.", flavor_text: null, power: null, toughness: null }), frame: "m15tokenartifacttext" },
  "enchantment creature": { card: designed({ title: "Lanternhollow Muse", cost: "{1}{W}", supertype: "Enchantment", subtypes: ["Spirit"], color_identity: ["white"], rules_text: "Vigilance", power: "2", toughness: "1" }), frame: "m15nyx" },
  // (ADDED on #568, recorded on origin/main ad4de3bc's lib/ — every entry
  // above unchanged.)
  "artifact creature": { card: designed({ title: "Ironclad Golem", cost: "{4}", supertype: "Artifact", subtypes: ["Golem"], color_identity: ["colorless"], rules_text: "Trample", flavor_text: null, power: "3", toughness: "3" }), frame: "m15artifact" },
};

function job(kind: string, plan: Record<string, unknown>, stepKey: string, extra: Record<string, unknown> = {}) {
  s.stepKey = stepKey;
  s.job = { id: "job-1", owner_id: USER, kind, status: "generating", request: {}, deck_id: null, error: null, plan, steps: [{ key: stepKey, label: "Card", status: "running" }], ...extra };
}

/** One step, run through the real credit wrapper: what was saved, the
 *  credits reserved and that the charge was kept (no refund) and stamped
 *  for settlement (`spend_ref`, which patch_job_step settles). */
async function runStep() {
  const result = await runNextJobStep("job-1", s.stepKey);
  expect(result.ok).toBe(true);
  const step = s.patched.at(-1)!;
  return {
    saved: s.created.at(-1) ?? null,
    step: { status: step.status, error: step.error ?? null, label: step.label ?? null, settles: typeof step.spend_ref === "string" && /^spend:job-1:/.test(step.spend_ref) },
    credits: s.spend.mock.calls.map((call) => ({ amount: call[0], reason: call[1] })),
    refunds: s.refund.mock.calls.length,
  };
}

beforeEach(() => {
  s.created = [];
  s.patched = [];
  s.inserted = [];
  s.answers = [];
  s.prompts = [];
  s.verified = EVERY;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(undefined);
  vi.restoreAllMocks();
  vi.spyOn(Math, "random").mockReturnValue(0);
});

describe("the single-card job's step saves what main saved", () => {
  it.each(Object.keys(CARDS))("%s", async (name) => {
    const { card, frame } = CARDS[name]!;
    job("card", { card, style: "oil painting", frame_template: frame, deck_id: null }, "card:0");
    pinned(`card step · ${name}`, await runStep());
  });
});

describe("the deck job's card step saves what main saved, and its frame", () => {
  // Since the AI deck cards got their FRAME (owner 2026-10-14) the save
  // carries `frame_style` — the frame resolveGeneratedFrame gives the card
  // (tests/unit/ai/deck-card-frame.test.ts); main saved none. Everything
  // else is main's record, byte for byte (the record is untouched).
  it.each(["creature", "artifact (Vehicle, on its frame)", "artifact with 'N+ |' lines", "land"])("%s", async (name) => {
    const { card, frame } = CARDS[name]!;
    const plan = { deck_title: "Deck", strategy: "Go wide.", theme: "embers", style: null, cards: [card], roles: [name === "creature" ? "commander" : "noncreature"], quantities: [1] };
    job("deck", plan, "card:0", { deck_id: "deck-1" });
    const out = await runStep();
    const { frame_style: frameStyle, ...saved } = out.saved as Record<string, unknown>;
    pinned(`deck step · ${name}`, { ...out, saved });
    expect(frameStyle).toEqual({ template: frame });
  });
});

describe("the deck remix of a printing saves what main saved", () => {
  const keys: (keyof typeof printings)[] = ["lea-255", "m21-239", "mrd-283", "dom-168", "c17-11", "tmsh-27", "eld-115", "dmr-215", "isd-51", "neo-141", "c13-281"];
  it.each(keys)("%s", async (key) => {
    const printing = scryfallCardSchema.parse(structuredClone(printings[key]));
    s.printing = printing;
    const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
    job("deck_remix", plan, "remix:0", { deck_id: "deck-1" });
    pinned(`remix printing · ${key}`, await runStep());
  });
});

describe("the deck remix of the user's own card saves what main saved", () => {
  const row = (over: Record<string, unknown>) => ({
    id: SOURCE_ID,
    title: "Kesh, Emberforge Warden",
    cost: "{2}{R}{R}",
    card_type: "creature",
    supertype: "Legendary",
    subtypes: ["Dwarf"],
    rarity: "rare",
    color_identity: ["red"],
    rules_text: "Haste\nWhenever Kesh attacks, it deals 1 damage to any target.",
    flavor_text: "Old flavour.",
    power: "3",
    toughness: "4",
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: null,
    face_content: null,
    frame_style: { template: "m15" },
    ...over,
  });
  const SOURCES: Record<string, Record<string, unknown>> = {
    creature: row({}),
    "Vehicle on the Vehicle frame": row({ title: "Skiff of Nine Lanterns", cost: "{3}", card_type: "artifact", supertype: null, subtypes: ["Vehicle"], color_identity: ["colorless"], rules_text: "Flying\nCrew 2", frame_style: { template: "m15vehicle", crown: false } }),
    "walker stored with its rows alone": row({ title: "Veyra, Tide Oracle", card_type: "planeswalker", subtypes: ["Veyra"], color_identity: ["blue"], cost: "{2}{U}{U}", rules_text: null, power: null, toughness: null, loyalty: "4", face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Draw a card." }, { cost: "-3", text: "Return target creature to its owner's hand." }] } }, frame_style: { template: "m15pw" } }),
    "saga with rows": row({ title: "The Long Thaw", card_type: "enchantment", supertype: null, subtypes: ["Saga"], color_identity: ["green"], cost: "{2}{G}", rules_text: "I — Draw a card.\nII, III — Create a 2/2 Bear.", power: null, toughness: null, face_content: { v: 1, saga: { intro: null, chapters: [{ numerals: [1], text: "Draw a card." }, { numerals: [2, 3], text: "Create a 2/2 Bear." }] } }, frame_style: { template: "saga" } }),
    // An artifact OFF the station frame that still holds station rows (its
    // frame was changed): the rows are nothing the remix reads.
    "artifact holding station rows off-frame": row({ title: "Counting Engine", cost: "{4}", card_type: "artifact", supertype: null, subtypes: ["Spacecraft"], color_identity: ["colorless"], rules_text: "Station\n8+ | Flying", power: "3", toughness: "3", face_content: { v: 1, station: { intro: "Other text", tiers: [{ threshold: 6, text: "Trample", pt: true }] } }, frame_style: { template: "m15artifact" } }),
  };
  it.each(Object.keys(SOURCES))("%s", async (name) => {
    s.source = SOURCES[name];
    const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: SOURCES[name]!.title, card_id: SOURCE_ID, scryfall_id: null }] };
    job("deck_remix", plan, "remix:0", { deck_id: "deck-1" });
    pinned(`remix own card · ${name}`, await runStep());
  });
});

describe("the plans the jobs store, the model mocked", () => {
  const plan = () => {
    const row = s.inserted.at(-1)!;
    return { kind: row.kind, plan: row.plan, steps: row.steps };
  };

  it.each(Object.keys(CARDS))("single card, frame random · %s", async (name) => {
    s.answers = [[CARDS[name]!.card], [CARDS[name]!.card]];
    const out = await createCardGenerationJob({ theme: "embers", frame: "random", cardType: CARDS[name]!.card.card_type as never });
    expect(out.ok).toBe(true);
    // (The random frame is the pool's first and its last: Math.random is
    // pinned below, so the pool itself is what is compared.)
    const first = plan();
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    s.answers = [[CARDS[name]!.card], [CARDS[name]!.card]];
    await createCardGenerationJob({ theme: "embers", frame: "random", cardType: CARDS[name]!.card.card_type as never });
    const last = plan();
    pinned(`card plan · ${name}`, { ...first, lastFrame: (last.plan as { frame_template: unknown }).frame_template, prompts: s.prompts });
  });

  const FILLS: Record<string, { want: string[]; locked: Record<string, unknown>; answer: Record<string, unknown> }> = {
    "rules text of a creature": { want: ["rules_text", "flavor_text"], locked: { title: "Emberwake Tyrant", card_type: "creature", subtypes: ["Dragon"], color_identity: ["red"], cost: "{3}{R}{R}", power: "4", toughness: "4" }, answer: designed() },
    "everything but the type of an artifact": { want: ["title", "cost", "rarity", "rules_text", "flavor_text", "stats", "tags"], locked: { card_type: "artifact", subtypes: ["Equipment"], color_identity: ["colorless"] }, answer: CARDS["artifact (Equipment)"]!.card },
    "rules text of a Vehicle": { want: ["rules_text"], locked: { title: "Skiff of Nine Lanterns", card_type: "artifact", subtypes: ["Vehicle"], color_identity: ["colorless"], power: "3", toughness: "3" }, answer: CARDS["artifact (Vehicle, on its frame)"]!.card },
    "rules text of a plain artifact whose text has 'N+ |' lines": { want: ["rules_text"], locked: { title: "Counting Engine", card_type: "artifact", subtypes: [], color_identity: ["colorless"] }, answer: CARDS["artifact with 'N+ |' lines"]!.card },
    "a walker's rows": { want: ["rules_text", "stats"], locked: { title: "Veyra, Tide Oracle", card_type: "planeswalker", supertype: "Legendary", subtypes: ["Veyra"], color_identity: ["blue"], cost: "{2}{U}{U}" }, answer: CARDS.planeswalker!.card },
    "the type too (create)": { want: ["card_type", "color_identity", "title", "rules_text", "stats"], locked: {}, answer: designed() },
    // The station fills that are NOT refused (owner 2026-10-14: only a fill
    // whose empty tier comes back empty is) — recorded on origin/main
    // 97481a22's lib/, so their plan, fill and credit stay main's.
    "station · rules text, no gap (a new text)": { want: ["rules_text"], locked: { ...SHIP_LOCKED, station_text: `${SHIP_LINE}\n2+ | Scry 1.\n9+ | Flying` }, answer: SHIP },
    "station · rules text, the gap the model writes": { want: ["rules_text"], locked: { ...SHIP_LOCKED, station_text: `When this Spacecraft enters,  scry 2.\n${SHIP_LINE}\n2+ | Whenever you cast an artifact spell, scry 1.\n9+ | ` }, answer: SHIP },
    "station · rules text and flavour, the gap written by place": { want: ["rules_text", "flavor_text"], locked: { ...SHIP_LOCKED, station_text: `${SHIP_LINE}\n3+ | \n9+ | Flying` }, answer: SHIP },
  };
  it.each(Object.keys(FILLS))("fill · %s", async (name) => {
    const { want, locked, answer } = FILLS[name]!;
    s.answers = [[answer], [answer]];
    const out = await createCardFillJob({ want: want as never, locked: locked as never, steer: {}, frame: undefined });
    expect(out.ok).toBe(true);
    const stored = plan();
    pinned(`fill plan · ${name}`, { ...stored, prompts: s.prompts });
    // …and the step that hands it to the creator, at its one credit.
    job("card_fill", stored.plan as Record<string, unknown>, "fill:0");
    s.job.steps = stored.steps as never;
    const result = await runNextJobStep("job-1", "fill:0");
    expect(result.ok).toBe(true);
    const step = s.patched.at(-1)!;
    pinned(`fill step · ${name}`, { status: step.status, fill: step.fill ?? null, credits: s.spend.mock.calls.map((call) => ({ amount: call[0], reason: call[1] })), refunds: s.refund.mock.calls.length });
  });
});

/** The AI dialog's sagas and two-part cards (PR 2, feat/ai-dialog-sagas-
 *  parts): NEW cases, recorded on that branch — main had no such fill.
 *  Every entry above is main's, unchanged. What each kind's plan stores,
 *  the step hands the creator and the credit it takes (one: one picture). */
describe("the AI dialog's sagas and two-part cards (new cases)", () => {
  const KINDS = ["saga", "adventure", "prepare", "split", "aftermath", "flip"] as const;
  it.each(KINDS)("layout fill · %s", async (kind) => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS[kind])]];
    const out = await createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: {}, frame: kind, layout: kind });
    expect(out.ok).toBe(true);
    const row = s.inserted.at(-1)!;
    pinned(`layout fill plan · ${kind}`, { kind: row.kind, plan: row.plan, steps: row.steps, prompts: s.prompts });
    job("card_fill", row.plan as Record<string, unknown>, "fill:0");
    s.job.steps = row.steps as never;
    const result = await runNextJobStep("job-1", "fill:0");
    expect(result.ok).toBe(true);
    const step = s.patched.at(-1)!;
    pinned(`layout fill step · ${kind}`, { status: step.status, fill: step.fill ?? null, credits: s.spend.mock.calls.map((call) => ({ amount: call[0], reason: call[1] })), refunds: s.refund.mock.calls.length });
  });
});

/** The AI dialog's double-faced cards (PR 3, feat/ai-dialog-dfc): NEW
 *  cases, recorded on that branch — main had no such fill. Every entry
 *  above is main's, unchanged. What each kind's plan stores, what BOTH of
 *  its steps hand the creator and the credits they take (two: one picture
 *  per face, each its own step). */
describe("the AI dialog's double-faced cards (new cases)", () => {
  const KINDS = ["transform", "mdfc", "dfc_saga", "dfc_token"] as const;
  it.each(KINDS)("dfc fill · %s", async (kind) => {
    s.answers = [[structuredClone(DFC_DESIGNS[kind])]];
    const out = await createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: {}, frame: DFC_FRONT[kind] as FrameTemplate, dfc: kind });
    expect(out.ok).toBe(true);
    const row = s.inserted.at(-1)!;
    pinned(`dfc fill plan · ${kind}`, { kind: row.kind, plan: row.plan, steps: row.steps, prompts: s.prompts });
    const fills: unknown[] = [];
    for (const key of ["fill:0", "fill:1"]) {
      job("card_fill", row.plan as Record<string, unknown>, key);
      s.job.steps = (row.steps as Array<Record<string, unknown>>).map((step) =>
        step.key === key ? { ...step, status: "running" } : { ...step, status: "done" },
      ) as never;
      const result = await runNextJobStep("job-1", key);
      expect(result.ok).toBe(true);
      const step = s.patched.at(-1)!;
      fills.push({ key, status: step.status, fill: step.fill ?? null });
    }
    pinned(`dfc fill steps · ${kind}`, { steps: fills, credits: s.spend.mock.calls.map((call) => ({ amount: call[0], reason: call[1] })), refunds: s.refund.mock.calls.length });
  });
});

/** The plain fills (Card type unticked) of a split, aftermath and Room
 *  card's Colour and Cost (TODO 4.27's Room follow-up (e)): the left part
 *  is designed alone. The request main's creator sends for them — the left
 *  part's fields, nothing of the right part — is pinned here as main's
 *  (ADDED on fix/two-part-ai-fill, recorded on origin/main 1cc38b383's
 *  lib/ before any change): the plan, the prompt and what the step hands
 *  the creator, byte for byte. */
const TWO_PART_PLAIN = {
  split: {
    locked: { title: "Fire", card_type: "instant", subtypes: [], rarity: "uncommon", rules_text: "Fire deals 2 damage divided as you choose among one or two targets." },
    kept: { kind: "split", title: "Ice", cost: "{1}{U}", rules_text: "Tap target permanent.\nDraw a card.", color_identity: ["blue"], template: "split", part_color: true },
    whole: ["red", "blue", "multicolor"],
    answer: designed({ title: "Fire", cost: "{1}{R}", card_type: "instant", subtypes: [], rarity: "uncommon", color_identity: ["red"], rules_text: "Fire deals 2 damage divided as you choose among one or two targets.", flavor_text: null, power: null, toughness: null, art_prompt: "A gout of flame splitting a frozen lake." }),
  },
  aftermath: {
    locked: { title: "Cleave", card_type: "sorcery", subtypes: [], rarity: "uncommon", rules_text: "Cleave deals 4 damage to target creature." },
    kept: { kind: "aftermath", title: "Regrowth Rite", cost: "{3}{G}", rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCreate two 2/2 green Wolf creature tokens.", color_identity: ["green"], template: "aftermath", part_color: true },
    whole: ["green", "red", "multicolor"],
    answer: designed({ title: "Cleave", cost: "{2}{R}", card_type: "sorcery", subtypes: [], rarity: "uncommon", color_identity: ["red"], rules_text: "Cleave deals 4 damage to target creature.", flavor_text: null, power: null, toughness: null, art_prompt: "An axe splitting a boulder." }),
  },
  room: {
    locked: { title: "Mildewed Study", card_type: "enchantment", subtypes: ["Room"], rarity: "uncommon", rules_text: "When you unlock this door, create a 1/1 white Spirit creature token with flying." },
    kept: { kind: "room", title: "Hall of Portraits", cost: "{3}{U}", rules_text: "When you unlock this door, draw two cards.", color_identity: ["blue"], template: "room", part_color: true },
    whole: ["blue", "white", "multicolor"],
    answer: designed({ title: "Mildewed Study", cost: "{1}{W}", card_type: "enchantment", subtypes: ["Room"], rarity: "uncommon", color_identity: ["white"], rules_text: "When you unlock this door, create a 1/1 white Spirit creature token with flying.", flavor_text: null, power: null, toughness: null, art_prompt: "A haunted manor's parlor, candles guttering." }),
  },
} as const;
type TwoPartPlainKind = keyof typeof TWO_PART_PLAIN;
const TWO_PART_PLAIN_KINDS = Object.keys(TWO_PART_PLAIN) as TwoPartPlainKind[];
/** The two fills each kind is pinned on: the Colour and the Cost together
 *  (create — Colors is never offered on an edit or a remix), and the Cost
 *  alone with the card's colour kept — as the creator holds two colours, a
 *  bare gold ["multicolor"] (normalizeColorSelection), which is what it
 *  pins. */
const TWO_PART_PLAIN_WANTS = {
  "colour and cost": ["color_identity", "cost"],
  "cost alone": ["cost"],
} as const;
type TwoPartPlainWant = keyof typeof TWO_PART_PLAIN_WANTS;
const TWO_PART_PLAIN_CASES = TWO_PART_PLAIN_KINDS.flatMap((kind) =>
  (Object.keys(TWO_PART_PLAIN_WANTS) as TwoPartPlainWant[]).map((want) => [kind, want] as const),
);
/** The fill's request as a creator sends it, with or without the kept right
 *  part (`kept_part`, this branch's creator) — on a Cost fill with the left
 *  part's own colours, from its cost as it stands (`left_colors`,
 *  leftPartColours: the answer's cost is the one it had). */
function twoPartPlainLocked(kind: TwoPartPlainKind, want: TwoPartPlainWant, withKept: boolean): Record<string, unknown> {
  const card = TWO_PART_PLAIN[kind];
  return {
    ...card.locked,
    ...(want === "cost alone" ? { color_identity: ["multicolor"] } : {}),
    ...(withKept
      ? { kept_part: { ...structuredClone(card.kept), ...(want === "cost alone" ? { left_colors: [...card.answer.color_identity] } : {}) } }
      : {}),
  };
}
async function runTwoPartPlainFill(kind: TwoPartPlainKind, want: TwoPartPlainWant, withKept: boolean) {
  const card = TWO_PART_PLAIN[kind];
  s.answers = [[structuredClone(card.answer)], [structuredClone(card.answer)]];
  const out = await createCardFillJob({ want: [...TWO_PART_PLAIN_WANTS[want]] as never, locked: twoPartPlainLocked(kind, want, withKept) as never, steer: {}, frame: undefined });
  expect(out.ok).toBe(true);
  const row = s.inserted.at(-1)!;
  expect(row.kind).toBe("card_fill");
  // (No `kind` in the record: these plans were recorded with their step
  // labels already waiting for the step — labelsWaitForTheStep is main's
  // older records' and is never laid over these.)
  const stored = { plan: row.plan, steps: row.steps };
  job("card_fill", stored.plan as Record<string, unknown>, "fill:0");
  s.job.steps = stored.steps as never;
  const result = await runNextJobStep("job-1", "fill:0");
  expect(result.ok).toBe(true);
  const step = s.patched.at(-1)!;
  return {
    plan: { ...stored, prompts: s.prompts },
    step: { status: step.status, fill: step.fill ?? null, credits: s.spend.mock.calls.map((call) => ({ amount: call[0], reason: call[1] })), refunds: s.refund.mock.calls.length },
  };
}

describe("a plain Colour or Cost fill of a two-part card, as main's creator asks it", () => {
  it.each(TWO_PART_PLAIN_CASES)("%s · %s", async (kind, want) => {
    const { plan, step } = await runTwoPartPlainFill(kind, want, false);
    pinned(`two-part plain fill plan · ${kind} · ${want}`, plan);
    pinned(`two-part plain fill step · ${kind} · ${want}`, step);
  });
});

/** …and the same fills as THIS branch's creator asks them, with the kept
 *  right part (`kept_part`, fix/two-part-ai-fill): NEW cases, recorded on
 *  that branch — main's creator never sent it. Every entry above is main's,
 *  unchanged. What moves against main's request: the prompt names the kept
 *  part; a Colour fill's `color_identity` is the WHOLE card's (Fire // Ice
 *  red and blue, M2) with the left half's own colour (`first_part_color`)
 *  and the look the plan judged (`part_color`); a Cost fill hands back the
 *  same cost. The credits are main's: one, for the one step. */
describe("a plain Colour or Cost fill of a two-part card, keeping its right part (new cases)", () => {
  it.each(TWO_PART_PLAIN_CASES)("%s · %s", async (kind, want) => {
    const { plan, step } = await runTwoPartPlainFill(kind, want, true);
    pinned(`two-part plain fill plan, right part kept · ${kind} · ${want}`, plan);
    pinned(`two-part plain fill step, right part kept · ${kind} · ${want}`, step);
    // A Colour fill: the WHOLE card's colour, the left part's own named; a
    // Cost fill: the left cost alone, the card's colour untouched.
    const card = TWO_PART_PLAIN[kind];
    const fill = step.fill as Record<string, unknown>;
    if (want === "colour and cost") {
      expect(fill.color_identity).toEqual(card.whole);
      expect(fill).toMatchObject({ part_color: true, first_part_color: card.answer.color_identity });
    } else {
      expect(fill).not.toHaveProperty("color_identity");
      expect(fill).not.toHaveProperty("part_color");
      expect(fill.cost).toBe(card.answer.cost);
    }
    expect(plan.prompts.join("\n")).toContain(`(title "${card.kept.title}"; mana cost ${card.kept.cost};`);
    // The price is main's request's, whatever the kept part says.
    expect(step.credits).toEqual((recorded[`two-part plain fill step · ${kind} · ${want}`] as { credits: unknown }).credits);
    expect(step.refunds).toBe(0);
  });

  // A whole colour the card's frame isn't published in (#935's check, item
  // 2): refused at PLAN time — no job, no step, nothing reserved — never a
  // save the gate refuses after the step's credit. (Not recorded: a refusal
  // has no payload.)
  it.each(TWO_PART_PLAIN_KINDS)("%s · a Colour fill whose whole colour isn't published on the frame (the look off) is refused before any charge", async (kind) => {
    const card = TWO_PART_PLAIN[kind];
    const template = card.kept.template;
    // Published in each part's own colour, never in gold.
    s.verified = EVERY.filter((key) => !key.startsWith(`${template}/`) || ["w", "u", "r", "g"].some((c) => key === frameComboKey(template, c)));
    s.answers = [[structuredClone(card.answer)], [structuredClone(card.answer)]];
    const locked = { ...twoPartPlainLocked(kind, "colour and cost", true), kept_part: { ...card.kept, part_color: undefined } };
    const out = await createCardFillJob({ want: ["color_identity", "cost"] as never, locked: locked as never, steer: {}, frame: undefined });
    expect(out).toEqual({ ok: false, code: "frame_unfit", error: expect.stringMatching(/^With its (right half|aftermath half|right door) kept, this card would be .+, and its frame isn't published in multicolor yet\. Try again, or set the card's colors yourself\. No credits were used\.$/) });
    expect(s.inserted).toHaveLength(0);
    expect(s.spend).not.toHaveBeenCalled();
    // …and published in gold, the same fill plans (the look off, named).
    s.verified = EVERY;
    s.answers = [[structuredClone(card.answer)], [structuredClone(card.answer)]];
    const ok = await createCardFillJob({ want: ["color_identity", "cost"] as never, locked: locked as never, steer: {}, frame: undefined });
    expect(ok.ok).toBe(true);
    expect((s.inserted.at(-1)!.plan as { fields: Record<string, unknown> }).fields).toMatchObject({ color_identity: card.whole, part_color: false });
    expect((s.inserted.at(-1)!.plan as { fields: Record<string, unknown> }).fields).not.toHaveProperty("first_part_color");
  });
});

/** The ONE single-card change (owner 2026-10-14): an Artifact Creature
 *  asked onto the creature's M15 frame by name lands on the artifact frame
 *  it borrows (resolveGeneratedFrame, artifactCreatureFrameFor) — main kept
 *  m15. Every other case of the by-name matrix is main's, byte for byte;
 *  these differ from main's record in `frame_template` alone. */
const ARTIFACT_CREATURE_MOVES: Record<string, { main: string; branch: string }> = {
  "card plan by name · artifact creature · m15": { main: "m15", branch: "m15artifact" },
  "card plan by name · creature that says Spacecraft · m15": { main: "m15", branch: "m15artifact" },
};

describe("the single-card job's plan, a frame asked for by name", () => {
  const cases = Object.keys(CARDS).flatMap((name) => ["m15", "m15artifact", CARDS[name]!.frame ?? "m15"].filter((frame, index, all) => all.indexOf(frame) === index).map((frame) => [name, frame] as const));
  it.each(cases)("%s · %s", async (name, frame) => {
    s.answers = [[CARDS[name]!.card], [CARDS[name]!.card]];
    const out = await createCardGenerationJob({ theme: "embers", frame: frame as FrameTemplate, cardType: CARDS[name]!.card.card_type as never });
    expect(out.ok).toBe(true);
    const row = s.inserted.at(-1)!;
    const value = { kind: row.kind, plan: row.plan, steps: row.steps };
    const key = `card plan by name · ${name} · ${frame}`;
    const moved = ARTIFACT_CREATURE_MOVES[key];
    if (!moved || UPDATE) return pinned(key, value);
    expect((value.plan as { frame_template: string }).frame_template).toBe(moved.branch);
    expect((recorded[key] as { plan: { frame_template: string } }).plan.frame_template).toBe(moved.main);
    pinned(key, { ...value, plan: { ...(value.plan as object), frame_template: moved.main } });
  });
});

describe("the record", () => {
  it("is written on request, and otherwise names exactly the cases above", () => {
    if (UPDATE) {
      writeFileSync(FIXTURE, `${JSON.stringify(fresh, null, 1)}\n`);
      return;
    }
    expect(Object.keys(fresh).sort()).toEqual(Object.keys(recorded).sort());
  });
});
