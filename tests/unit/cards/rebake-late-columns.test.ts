import { describe, expect, it, vi } from "vitest";
import { chainClient, type ChainCall } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// The automatic re-bake on a database migration 0219 has not reached yet
// (Supabase's runner lags or fails silently: docs/ENVIRONMENTS.md §4) — the
// #910 check's merge blocker. The cron's candidate read drops each missing
// late column (lib/cards/bake-select.ts selectBakeColumns) and must hand it
// on as NULL: a scope function reads an ABSENT column as "can't judge →
// affected", and v81 would have re-baked every public card. And v81's scope
// is the display twins alone: a rules-area span the database has not flagged
// YET is never what the sweep draws italic.
// ---------------------------------------------------------------------------

vi.mock("@/lib/render/card-image", () => ({ renderCardImage: vi.fn() }));
vi.mock("@/lib/cards/bake-render", () => ({ resolveBakeArt: vi.fn(), renderBackFace: vi.fn() }));
vi.mock("@/lib/cards/cache-purge", () => ({ purgeCardCdnCache: vi.fn() }));
vi.mock("@/lib/pips/queries", () => ({ getPipOverrides: async () => null }));
vi.mock("@/lib/cards/frame-profile-overrides", () => ({
  getFrameProfileOverrides: async () => ({}),
  readFrameProfileOverrides: async () => ({}),
}));

import { runRebakeBatch } from "@/lib/cards/rebake-batch";
import { CARD_LAYOUT_VERSION, ITALIC_TEXT_LAYOUT_VERSION } from "@/lib/cards/layout-version";

const card = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  owner_id: "o1",
  visibility: "public",
  updated_at: "2026-12-01T00:00:00Z",
  title: "Grizzly Bears",
  nickname: null,
  cost: "{1}{G}",
  card_type: "creature",
  supertype: null,
  printed_types: null,
  subtypes: ["Bear"],
  rarity: "common",
  color_identity: ["green"],
  rules_text: "Trample",
  flavor_text: null,
  power: "2",
  toughness: "2",
  loyalty: null,
  defense: null,
  artist_credit: "x",
  art_url: null,
  art_position: null,
  frame_style: { template: "m15" },
  set_icon_url: null,
  set_icon_code: null,
  back_face: null,
  face_content: null,
  watermark: null,
  set_code: null,
  collector_number: null,
  lang: "en",
  rendered_back_image_url: null,
  title_markup: null,
  printed_subtypes: null,
  // The stamp before v81, a stored bake.
  layout_version: ITALIC_TEXT_LAYOUT_VERSION - 1,
  rendered_image_url: `https://x/card-renders/o1/${id}.png`,
  rendered_at: "2026-12-01T00:00:00Z",
  ...patch,
});

/** PostgREST over `rows`: 42703 for every column in `missing`, else each row
 *  with exactly the columns asked for. */
function database(rows: Array<Record<string, unknown>>, missing: readonly string[]) {
  return chainClient((table: string, calls: ChainCall[]) => {
    if (table !== "cards") return { data: [] };
    const columns = String(calls.find((c) => c.method === "select")?.args[0] ?? "").split(/,\s*/);
    const absent = missing.find((m) => columns.includes(m));
    if (absent) return { data: null, error: { code: "42703", message: `column cards.${absent} does not exist` } };
    return { data: rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null]))) };
  });
}

const dryRun = (stub: ReturnType<typeof database>) =>
  runRebakeBatch(stub.client as never, { scope: { kind: "sweep" }, limit: 50, dry: true, billingEnabled: true });

describe("v81's sweep on a database 0219 has not reached (the twins' columns missing)", () => {
  it("is shipped (a later bump — v82, the dungeon — scopes these cards out: they are stamped for it too)", () => {
    expect(CARD_LAYOUT_VERSION).toBeGreaterThanOrEqual(ITALIC_TEXT_LAYOUT_VERSION);
  });

  it("re-bakes nothing: every card is stamped — the plain one, and one whose rules hold a span 0219 has not flagged yet", async () => {
    const rows = [card("plain"), card("span", { rules_text: "Has *flying*." }), card("types", { printed_types: "*Legendary* Creature" })];
    const result = await dryRun(database(rows, ["title_markup", "printed_subtypes"]));
    expect(result).toMatchObject({ ok: true, plan: { rebake: 0, stamp: 3, optIn: 0 } });
  });

  it("on the migrated database: a twin's card is re-baked (it draws its styled name), a flagged card stamped", async () => {
    const rows = [
      card("twin", { title: "Grizzly Bears", title_markup: "*Grizzly* Bears" }),
      card("flagged", { rules_text: "Has *flying*.", frame_style: { template: "m15", markup: "literal" } }),
      card("plain"),
    ];
    const result = await dryRun(database(rows, []));
    expect(result).toMatchObject({ ok: true, plan: { rebake: 1, stamp: 2, optIn: 0 } });
  });
});
