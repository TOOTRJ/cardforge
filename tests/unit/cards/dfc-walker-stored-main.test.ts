import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// TODO 5.13a, the independent check of #876 (L2, M1): two stored shapes no
// app path writes but a row can hold, edited through the REAL
// updateCardAction exactly as on origin/main —
//   • a transform card whose `frame_style.dfcIcon` is "spark" (a direct
//     PostgREST write: no CHECK). The spark is in the vocabulary since 5.13a,
//     but until a spark back body exists it reads as main read it (as
//     arrows): every edit saves, refuses and writes what main did;
//   • a BATTLE whose back is a legacy planeswalker back (an import from
//     before the walker-face drop): it keeps the back on every edit, as on
//     main — the new refusal of a planeswalker back (M1) is a new card's.
// fixtures/dfc-walker-stored-main-outcomes.json was recorded on origin/main
// 3a4c6cc27 by this file with DFC_WALKER_STORED_CAPTURE set to the base
// (re-record there, never on a branch).
// TODO 5.13b moves the outcomes it was built to move, and no other
// (MOVED_BY_5_13B): the spark family is a family the save takes since its
// walker back exists — owner Q3's refusal is live, so a crafted spark row
// whose back is no planeswalker saves an edit of its back only once it
// leaves the spark (the refusal says so), and a family patch naming the
// spark is taken; the enum's words name the spark; and a battle's legacy
// walker back that an edit names a body for lands on the walker back body
// it derives (m15pwdfcback, where it is verified), as any legacy back does.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({ verified: [] as string[], existing: null as unknown, client: null as unknown }));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: USER, is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => state.verified }));
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => state.existing,
  isSlugTakenForCurrentUser: async () => false,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () => ({ premiumFrames: true, removeWatermark: false, cardCapacity: -1 }),
}));
vi.mock("@/lib/cards/bake-render", () => ({ bakeAndPersistCardRender: vi.fn() }));
vi.mock("@/lib/decks/membership", () => ({ addCustomCardEntryToDeck: vi.fn() }));
vi.mock("@/lib/analytics/funnel-server", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/cards/revalidate", () => ({
  purgeHiddenCard: vi.fn(),
  purgeHiddenCards: vi.fn(),
  revalidateCardListSurfaces: vi.fn(),
  revalidateCardPaths: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { updateCardAction } from "@/lib/cards/actions";
import { DFC_SPARK_NEEDS_WALKER_BACK } from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

/** JSON with its keys sorted and undefined dropped. */
function canon(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = canon(v);
    }
    return out;
  }
  return value;
}

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && (called(calls, "insert") || called(calls, "update"))) return { data: { id: CARD, slug: "x" }, error: null };
    return { data: null, error: null, count: 0 };
  });
  state.client = stub.client;
  return stub;
}

const THREE = "+1: Up.\n−2: Hit.\n−8: Win.";
const FIVE = "Static one.\nStatic two.\n+1: Up.\n−2: Hit.\n−3: More.\n−8: Win.";

function back(type: string, template: string | null, colour: string[] | null) {
  return {
    title: "Crafted Back",
    card_type: type,
    ...(type === "creature" ? { power: "3", toughness: "3" } : {}),
    ...(type === "planeswalker" ? { loyalty: "4" } : {}),
    rules_text: THREE,
    ...(template ? { frame_style: { template } } : {}),
    ...(colour ? { color_identity: colour } : {}),
  };
}

function row(template: string, type: string, frameStyle: Record<string, unknown>, backFace: Record<string, unknown>) {
  return {
    id: CARD,
    owner_id: USER,
    title: "Stored",
    slug: "stored",
    color_identity: ["white"],
    card_type: type,
    supertype: null,
    subtypes: [],
    rules_text: null,
    loyalty: null,
    power: type === "creature" ? "2" : null,
    toughness: type === "creature" ? "2" : null,
    defense: type === "battle" ? "4" : null,
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: backFace,
    frame_preview: false,
    frame_style: { template, finish: "regular", ...frameStyle },
  };
}

const ROWS: Record<string, ReturnType<typeof row>> = {
  "spark-stored": row("m15dfcfront", "creature", { dfcIcon: "spark" }, back("creature", "m15dfcback", ["white"])),
  "battle-legacy-walker-back": row("battle", "battle", {}, back("planeswalker", null, null)),
};

function patchesFor(stored: ReturnType<typeof row>): [string, Record<string, unknown>][] {
  const storedBack = stored.back_face;
  const list: [string, Record<string, unknown>][] = [
    ["retitle", { title: "Retitled" }],
    ["rules5", { rules_text: FIVE }],
  ];
  for (const family of ["arrows", "sunmoon", "moon", "compass", "fan", "spark", "comet"]) list.push([`anat-${family}`, { frame_anatomy: { dfcIcon: family } }]);
  for (const family of ["arrows", "sunmoon", "spark"]) list.push([`fs-${family}`, { frame_style: { ...stored.frame_style, dfcIcon: family } }]);
  for (const type of ["creature", "land", "planeswalker", "sorcery", "artifact"]) list.push([`backtype-${type}`, { back_face: { ...storedBack, card_type: type } }]);
  list.push(["back-rules5", { back_face: { ...storedBack, rules_text: FIVE } }]);
  list.push(["back-rules3", { back_face: { ...storedBack, rules_text: THREE } }]);
  for (const template of ["m15borderlesspw", "m15borderlesspwtall", "m15dfcback", "m15dfcbackleft"]) {
    list.push([`backtpl-${template}`, { back_face: { ...storedBack, frame_style: { template } } }]);
  }
  list.push(["back-retitle", { back_face: { ...storedBack, title: "Back Retitled" } }]);
  for (const template of ["m15dfcfront", "m15"]) list.push([`front-${template}`, { frame_style: { template } }]);
  return list;
}

async function outcomes(): Promise<Record<string, unknown>> {
  state.verified = FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));
  const out: Record<string, unknown> = {};
  for (const [name, stored] of Object.entries(ROWS)) {
    for (const [patchName, patch] of patchesFor(stored)) {
      state.existing = stored;
      const stub = db();
      const result = await updateCardAction(CARD, patch as never);
      const entry = stub.forTable("cards").find((e) => called(e.calls, "update"));
      out[`${name}|${patchName}`] = canon({ result, written: payloadOf(entry?.calls ?? [], "update") ?? null });
    }
  }
  return out;
}

const FIXTURE = path.join(process.cwd(), "tests/unit/cards/fixtures/dfc-walker-stored-main-outcomes.json");

/** The outcomes TODO 5.13b moves on purpose (see the header). */
const MOVED_BY_5_13B = [
  "spark-stored|anat-arrows",
  "spark-stored|anat-spark",
  "spark-stored|anat-comet",
  "spark-stored|fs-spark",
  "spark-stored|backtype-creature",
  "spark-stored|backtype-land",
  "spark-stored|backtype-planeswalker",
  "spark-stored|backtype-sorcery",
  "spark-stored|backtype-artifact",
  "spark-stored|back-rules5",
  "spark-stored|back-rules3",
  "spark-stored|backtpl-m15borderlesspw",
  "spark-stored|backtpl-m15borderlesspwtall",
  "spark-stored|backtpl-m15dfcback",
  "spark-stored|backtpl-m15dfcbackleft",
  "spark-stored|back-retitle",
  "battle-legacy-walker-back|anat-spark",
  "battle-legacy-walker-back|anat-comet",
  "battle-legacy-walker-back|fs-spark",
  "battle-legacy-walker-back|backtpl-m15borderlesspw",
  "battle-legacy-walker-back|backtpl-m15borderlesspwtall",
  "battle-legacy-walker-back|backtpl-m15dfcback",
  "battle-legacy-walker-back|backtpl-m15dfcbackleft",
];
const capture = process.env.DFC_WALKER_STORED_CAPTURE;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every outcome", async () => {
    const out = await outcomes();
    fs.writeFileSync(FIXTURE, JSON.stringify({ base: capture, outcomes: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, hash(v)])) }, null, 1) + "\n");
  }, 120_000);
});

describe.skipIf(Boolean(capture))("a stored spark family and a battle's legacy walker back edit as on main (TODO 5.13a) — but what 5.13b's walker bodies move", () => {
  it("every edit's outcome — saved or refused, and what is written — is main's, but the list 5.13b moves", async () => {
    const main = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as { outcomes: Record<string, string> };
    const out = await outcomes();
    expect(Object.keys(out).sort()).toEqual(Object.keys(main.outcomes).sort());
    const differ = Object.entries(out).filter(([key, value]) => hash(value) !== main.outcomes[key]).map(([key]) => key);
    expect([...differ].sort()).toEqual([...MOVED_BY_5_13B].sort());
    // What they moved to.
    const spark = { ok: false, fieldErrors: { "back_face.frame_style": DFC_SPARK_NEEDS_WALKER_BACK } };
    for (const key of MOVED_BY_5_13B.filter((k) => k.startsWith("spark-stored|back"))) {
      if (key === "spark-stored|backtype-planeswalker") continue;
      expect(out[key], key).toMatchObject({ result: spark });
    }
    // (A walker back can't come in through a type edit: the stored body is
    // set, as for any back.)
    expect(out["spark-stored|backtype-planeswalker"]).toMatchObject({ result: { ok: false, fieldErrors: { "back_face.card_type": expect.any(String) } } });
    expect(out["spark-stored|fs-spark"]).toMatchObject({ result: spark });
    expect(out["spark-stored|anat-arrows"]).toMatchObject({ result: { ok: true }, written: { frame_style: { dfcIcon: "arrows" } } });
    expect(out["spark-stored|anat-spark"]).toMatchObject({ result: { ok: true }, written: { frame_style: { dfcIcon: "spark" } } });
    for (const key of ["spark-stored|anat-comet", "battle-legacy-walker-back|anat-comet"]) {
      expect(out[key], key).toMatchObject({ result: { ok: false, fieldErrors: { frame_anatomy: expect.stringContaining("\"spark\"") } } });
    }
    for (const template of ["m15borderlesspw", "m15borderlesspwtall", "m15dfcback", "m15dfcbackleft"]) {
      expect(out[`battle-legacy-walker-back|backtpl-${template}`], template).toMatchObject({ result: { ok: true }, written: { back_face: { frame_style: { template: "m15pwdfcback" } } } });
    }
    // (The edits that moved on #876's first head: the spark row's back
    // edits and its frame_anatomy → arrows, among the cases above — since
    // 5.13b the back edits are the spark's refusal above.)
    expect(out["spark-stored|backtype-creature"]).toMatchObject({ result: spark });
    expect(out["battle-legacy-walker-back|back-retitle"]).toMatchObject({ result: { ok: true } });
  }, 120_000);
});
