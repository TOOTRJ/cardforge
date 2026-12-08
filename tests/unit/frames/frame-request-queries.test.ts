import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// /admin/frame-requests reads (TODO 1.6): who gets data, which window the RPC
// is asked for, and how its rows become the panel's rows. The SQL itself is
// migration 0123 (tests/unit/db/frame-requests-migration.test.ts).
// ---------------------------------------------------------------------------

const mocks = vi.hoisted(() => ({
  getCurrentProfile: vi.fn(),
  isAdminConfigured: vi.fn(),
  createAdminClient: vi.fn(),
  rpc: vi.fn(),
  getVerifiedFrameKeys: vi.fn(async (): Promise<string[]> => []),
}));

vi.mock("@/lib/cards/frame-reviews", () => ({
  getVerifiedFrameKeys: mocks.getVerifiedFrameKeys,
}));

vi.mock("@/lib/supabase/server", () => ({
  getCurrentProfile: mocks.getCurrentProfile,
}));

vi.mock("@/lib/supabase/admin", () => ({
  isAdminConfigured: mocks.isAdminConfigured,
  createAdminClient: mocks.createAdminClient,
}));

import {
  getFrameRequestSummary,
  mapFrameRequestRows,
  parseFrameRequestWindow,
  sortFrameRequestRows,
  windowSince,
} from "@/lib/frames/frame-request-queries";

const RPC_ROWS = [
  {
    signature: "borderless/standard+crown",
    label: "Borderless frame",
    set_code: "dmu",
    cause: "missing",
    status: "nearest",
    template: "m15",
    n: "3",
    users: "2",
    last_seen: "2026-09-27T10:00:00.000Z",
    sample_scryfall_id: "8df6603a-38c1-4d18-8b84-6211e9a7cc09",
    sample_collector: "435",
    art_flags: ["window-cropped", "bogus"],
  },
  {
    signature: "borderless/poster",
    label: "Artist-lettered borderless poster",
    set_code: "spg",
    cause: "missing",
    status: "unsupported",
    template: "m15",
    n: 1,
    users: 0,
    last_seen: "2026-09-24T10:00:00.000Z",
    sample_scryfall_id: null,
    sample_collector: null,
    art_flags: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.createAdminClient.mockReturnValue({ rpc: mocks.rpc });
  mocks.rpc.mockResolvedValue({ data: RPC_ROWS, error: null });
});

describe("getFrameRequestSummary", () => {
  it("is null for non-admins and guests (the page 404s), without touching the RPC", async () => {
    mocks.getCurrentProfile.mockResolvedValue({ is_admin: false });
    expect(await getFrameRequestSummary("30")).toBeNull();
    mocks.getCurrentProfile.mockResolvedValue(null);
    expect(await getFrameRequestSummary("30")).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reads the window through the admin client and maps the rows", async () => {
    mocks.getCurrentProfile.mockResolvedValue({ is_admin: true });
    mocks.isAdminConfigured.mockReturnValue(true);

    const summary = await getFrameRequestSummary("90");
    const [name, args] = mocks.rpc.mock.calls[0];
    expect(name).toBe("admin_frame_request_counts");
    const days = (Date.now() - Date.parse(args.p_since)) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThan(90.1);

    expect(summary?.window).toBe("90");
    expect(summary?.totalRequests).toBe(4);
    expect(summary?.error).toBeNull();
    // Sheoldred DMU #435's row, logged on the bordered landing before the
    // borderless frame drew its crown (4.6f wave 2a): answered there since
    // the frames audit of 2026-11-22 — no item blocks it.
    expect(summary?.rows[0]).toMatchObject({
      signature: "borderless/standard+crown",
      cause: "missing",
      count: 3,
      users: 2,
      forGood: false,
      inRegistry: true,
      drawnNow: true,
      blockedBy: null,
      artFlags: ["window-cropped"],
      sampleUrl: "https://scryfall.com/card/dmu/435",
      templateLabel: "M15 (2015) Standard",
    });
    expect(summary?.rows[1]).toMatchObject({
      signature: "borderless/poster",
      status: "unsupported",
      forGood: true,
      sampleUrl: null,
      artFlags: [],
    });
  });

  it("asks for all time with a null since", async () => {
    mocks.getCurrentProfile.mockResolvedValue({ is_admin: true });
    mocks.isAdminConfigured.mockReturnValue(true);
    await getFrameRequestSummary("all");
    expect(mocks.rpc).toHaveBeenCalledWith("admin_frame_request_counts", { p_since: null });
  });

  it("says why the list is empty when the RPC fails or the admin key is missing", async () => {
    mocks.getCurrentProfile.mockResolvedValue({ is_admin: true });
    mocks.isAdminConfigured.mockReturnValue(true);
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "function does not exist" } });
    const failed = await getFrameRequestSummary("30");
    expect(failed?.rows).toEqual([]);
    expect(failed?.error).toBe("Couldn't read the request log.");

    mocks.isAdminConfigured.mockReturnValue(false);
    const unconfigured = await getFrameRequestSummary("30");
    expect(unconfigured?.rows).toEqual([]);
    expect(unconfigured?.error).toMatch(/admin key/i);
  });
});

describe("the page's order (D4)", () => {
  const rows = mapFrameRequestRows([
    { ...RPC_ROWS[0], signature: "future", n: 9, users: 1, last_seen: "2026-09-27T00:00:00.000Z" },
    { ...RPC_ROWS[0], signature: "japan-showcase", n: 2, users: 2, last_seen: "2026-09-20T00:00:00.000Z" },
    { ...RPC_ROWS[0], signature: "borderless/planeswalker", n: 5, users: 1, last_seen: "2026-09-26T00:00:00.000Z" },
    { ...RPC_ROWS[0], signature: "borderless/poster", n: 5, users: 1, last_seen: "2026-09-27T12:00:00.000Z" },
  ]);

  it("puts distinct users first, then requests, then the latest", () => {
    expect(sortFrameRequestRows(rows).map((row) => row.signature)).toEqual([
      "japan-showcase", // 2 users beat 9 requests from one
      "future",
      "borderless/poster", // 5 requests each: the later one first
      "borderless/planeswalker",
    ]);
    // Pure: the input keeps its order.
    expect(rows[0].signature).toBe("future");
  });

  it("is the order the summary hands the page, whatever order the RPC returned", async () => {
    mocks.getCurrentProfile.mockResolvedValue({ is_admin: true });
    mocks.isAdminConfigured.mockReturnValue(true);
    mocks.rpc.mockResolvedValue({
      data: [
        { ...RPC_ROWS[0], signature: "future", n: 9, users: 1 },
        { ...RPC_ROWS[0], signature: "japan-showcase", n: 2, users: 2 },
      ],
      error: null,
    });
    const summary = await getFrameRequestSummary("30");
    expect(summary?.rows.map((row) => row.signature)).toEqual(["japan-showcase", "future"]);
  });
});

describe("window helpers", () => {
  it("parses the window param, defaulting to 30 days", () => {
    expect(parseFrameRequestWindow("90")).toBe("90");
    expect(parseFrameRequestWindow("all")).toBe("all");
    expect(parseFrameRequestWindow("7")).toBe("30");
    expect(parseFrameRequestWindow(undefined)).toBe("30");
  });

  it("turns a window into the RPC's since", () => {
    const now = Date.parse("2026-09-28T00:00:00.000Z");
    expect(windowSince("30", now)).toBe("2026-08-29T00:00:00.000Z");
    expect(windowSince("all", now)).toBeNull();
  });

  it("maps the cause, and reads anything but 'unverified' as missing (D1)", () => {
    const [unverified, missing, junk] = mapFrameRequestRows([
      { ...RPC_ROWS[0], cause: "unverified" },
      { ...RPC_ROWS[0], cause: "missing" },
      { ...RPC_ROWS[0], cause: "stale" },
    ]);
    expect([unverified.cause, missing.cause, junk.cause]).toEqual(["unverified", "missing", "missing"]);
  });

  it("flags a signature the registry doesn't know (D6)", () => {
    const [known, retired] = mapFrameRequestRows([
      RPC_ROWS[0],
      { ...RPC_ROWS[0], signature: "retired/seed-example" },
    ]);
    expect(known.inRegistry).toBe(true);
    expect(retired).toMatchObject({ inRegistry: false, forGood: false, blockedBy: null });
  });

  it("answers a crown / two-colour row logged before 4.6a / 4.6b where its frame draws the piece now (4.6 review)", () => {
    const at = (signature: string, template: string) =>
      mapFrameRequestRows([{ ...RPC_ROWS[0], signature, template }])[0];
    // Drawn now: the same printing imports exact today, and no item blocks it.
    for (const [signature, template] of [
      ["era/2015+crown", "m15"],
      ["era/2015+crown", "m15artifact"],
      ["era/2015+crown", "m15land"],
      ["era/2015+two-colour", "m15"],
      ["era/2015+two-colour", "m15land"],
      ["era/2015+two-colour-hybrid", "m15"],
      // 4.6f wave 2c: the snow frames draw the band and the land's pairs;
      // devoid's two-colour printings ARE its gold frame.
      ["era/2015+crown", "m15snow"],
      ["era/2015+crown", "m15snowland"],
      ["era/2015+two-colour", "m15snowland"],
      ["era/2015+two-colour", "m15devoid"],
      // TODO 4.48: the full-art token templates draw the token's own crown
      // and its split (a token is never hybrid: no cost).
      ["token/m20+crown", "m20token"],
      ["token/m20+crown", "m20tokenartifacttext"],
      ["token/m20+two-colour", "m20token"],
      ["token/m20+two-colour", "m20tokentall"],
      // TODO 4.6f: the adventure frame draws its crown (WOE #220 Beluna).
      ["layout/2015+crown", "adventure"],
      // A borderless printing logged on its BORDERED landing (1.18: an
      // import's picture is the window's) where its borderless twin draws
      // the piece now: the crown since 4.6f wave 2a (frames audit
      // 2026-11-22).
      ["borderless/standard+crown", "m15"],
      ["borderless/standard+crown", "m15artifact"],
      // The layout frames' two-colour gap names its item per frame: a split
      // or aftermath printing in two colours is two one-colour parts since
      // 4.26, and the gap was born beside its hybrid twin (never a hybrid
      // row).
      ["layout/2015+two-colour", "split"],
      ["layout/2015+two-colour", "aftermath"],
      // The borderless Spacecraft lands on the bordered Station frame by
      // design (its own frame is a creator pick): nothing left to build.
      ["borderless/standard+station", "m15station"],
      // TODO 4.6f (owner 2026-11-25): the saga frame draws its crown (DSK
      // #75) and its gold-split pairs (KHM #201).
      ["layout/2015+crown", "saga"],
      ["layout/2015+two-colour", "saga"],
    ]) {
      expect(at(signature, template), `${signature} on ${template}`).toMatchObject({ drawnNow: true, blockedBy: null });
    }
    // Still open, with the item that finishes it:
    for (const [signature, template] of [
      ["era/2015+crown", "m15devoid"], // no devoid crown (owner round 20)
      ["era/2015+two-colour-hybrid", "m15devoid"], // the one hybrid devoid print (MH3 #253) is a true split
      // A split-only frame that hosts creatures can't tell a hybrid row
      // from a gold one (like m15artifact below).
      ["era/2015+two-colour", "m15snow"],
      // A borderless land logged on its bordered landing: the borderless
      // land frame draws no crown (no crowned twin of its masters).
      ["borderless/land+crown", "m15land"],
      // The saga draws the gold-split dress only (no hybrid saga was printed).
      ["layout/2015+two-colour-hybrid", "saga"],
      ["token/m20+crown", "m15token"], // 4.48's pill crown
      // A showcase station printing on the bordered Spacecraft frame (TRK
      // #557): the tiers are drawn there, but the row is still nearest — the
      // showcase's own design is 4.11's.
      ["showcase+station", "m15station"],
      // Logged before the hybrid dress had its own gap: may be a hybrid
      // artifact, which m15artifact doesn't draw yet.
      ["era/2015+two-colour", "m15artifact"],
      ["era/2015+two-colour-hybrid", "m15artifact"],
      ["era/2003+two-colour", "modern"],
    ]) {
      const row = at(signature, template);
      expect(row.drawnNow, `${signature} on ${template}`).toBe(false);
      expect(row.blockedBy, `${signature} on ${template}`).not.toBeNull();
    }
    // No template recorded, or an unknown signature: never answered.
    expect(at("era/2015+crown", null as unknown as string).drawnNow).toBe(false);
    expect(at("retired/seed+crown", "m15").drawnNow).toBe(false);
  });

  it("keeps an unknown template's raw key as its label", () => {
    const [row] = mapFrameRequestRows([{ ...RPC_ROWS[0], template: "retired-frame" }]);
    expect(row.templateLabel).toBe("retired-frame");
  });
});

// TODO 4.55 (owner Round 77): a row logged as `era/2015+tall-box` before the
// arch's tall box existed landed on the regular box, which never draws it —
// it is ANSWERED once the tall box is verified in every colour its set's
// pinned printings print (the same printings import exact then).
describe("the arch's tall box: logged `era/2015+tall-box` rows (TODO 4.55)", () => {
  const row = (set_code: string, template = "m15tokentext") => ({
    ...RPC_ROWS[0],
    signature: "era/2015+tall-box",
    set_code,
    template,
  });
  const keys = (...combos: string[]) => new Set(combos);

  it("stays open until the tall box is verified in the set's colours, then is answered with no blocking item", () => {
    expect(mapFrameRequestRows([row("takh")])[0]).toMatchObject({ drawnNow: false, blockedBy: "4.55" });
    expect(mapFrameRequestRows([row("takh")], keys("m15tokentall/b"))[0].drawnNow).toBe(false);
    expect(mapFrameRequestRows([row("takh")], keys("m15tokentall/w"))[0]).toMatchObject({ drawnNow: true, blockedBy: null });
    // The Clues: the artifact dress's colourless key.
    expect(mapFrameRequestRows([row("tsoi", "m15tokenartifacttext")], keys("m15tokentall/c"))[0].drawnNow).toBe(false);
    expect(mapFrameRequestRows([row("tsoi", "m15tokenartifacttext")], keys("m15tokenartifacttall/c"))[0].drawnNow).toBe(true);
    // TC18 prints three: white, red and a Clue — every one must be ticked.
    expect(mapFrameRequestRows([row("tc18")], keys("m15tokentall/w", "m15tokentall/r"))[0].drawnNow).toBe(false);
    expect(mapFrameRequestRows([row("tc18")], keys("m15tokentall/w", "m15tokentall/r", "m15tokenartifacttall/c"))[0].drawnNow).toBe(true);
  });

  it("answers nothing else: another signature, a set with no pin", () => {
    const all = keys("m15tokentall/w", "m15tokentall/b", "m15tokentall/r", "m15tokenartifacttall/c");
    // (Not the crown: the arch draws it since TODO 4.53b.)
    expect(mapFrameRequestRows([{ ...row("tdom"), signature: "era/2015+two-colour" }], all)[0].drawnNow).toBe(false);
    expect(mapFrameRequestRows([row("tgrn")], all)[0].drawnNow).toBe(false);
    expect(mapFrameRequestRows([row("tdom")], all)[0].drawnNow).toBe(true);
  });

  it("is what the summary hands the admin page, read against the verified combos", async () => {
    mocks.getCurrentProfile.mockResolvedValue({ is_admin: true });
    mocks.isAdminConfigured.mockReturnValue(true);
    mocks.rpc.mockResolvedValue({ data: [row("trix")], error: null });
    mocks.getVerifiedFrameKeys.mockResolvedValueOnce(["m15tokentall/r"]);
    expect((await getFrameRequestSummary("30"))?.rows[0]).toMatchObject({ signature: "era/2015+tall-box", drawnNow: true });
    mocks.getVerifiedFrameKeys.mockResolvedValueOnce([]);
    expect((await getFrameRequestSummary("30"))?.rows[0]).toMatchObject({ drawnNow: false, blockedBy: "4.55" });
  });
});
