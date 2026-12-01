import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { createHash } from "node:crypto";

// ---------------------------------------------------------------------------
// GET /api/cards/[id]/png for a LANDSCAPE card — a Battle or a Split (owner
// 2026-11-30): every download comes out PORTRAIT, the physical card, its
// design turned a quarter turn ANTICLOCKWISE (lib/render/portrait-download.ts)
// — the landscape card's top-left (where its title starts) at the file's
// bottom-left, never the other way round:
//
//   * a free viewer's stored bake (round, square, JPEG) is turned after it is
//     fitted and squared — the same pixels, standing up;
//   * a paid viewer's live render (round, square, JPEG) the same;
//   * a print file (800 ppi, bleed, MPC, print=1) arrives upright from
//     renderCardPrint (lib/render/card-print.ts — its own tests) and is
//     NOT turned again here;
//   * both faces of a battle are two portrait cards side by side;
//   * the turn joins the ETag only for a landscape face: a file saved
//     before it never answers 304, and every portrait card's tag is the one
//     it had (card-png-route-faces.test.ts holds main's formula).
//
// Display — the stored bake, /render-cdn, the share image — stays landscape;
// the route only turns what it hands out.
// ---------------------------------------------------------------------------

const ID = "33333333-3333-4333-8333-333333333333";
const HOST = "https://zkwkisxoqdhdchqyjwdc.supabase.co";
const RENDERS = `${HOST}/storage/v1/object/public/card-renders/o`;
const FRONT_BAKE = `${RENDERS}/${ID}.png?v=1`;
const BACK_BAKE = `${RENDERS}/${ID}.back.png?v=1`;

const state = vi.hoisted(() => ({
  card: null as Record<string, unknown> | null,
  paid: false,
  render: vi.fn(),
  print: vi.fn(),
  fetched: [] as string[],
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.card }) }) }) }),
  }),
  getCurrentUser: async () => ({ id: "viewer-1" }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}), isAdminConfigured: () => false }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/analytics/funnel-server", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () =>
    state.paid ? { maxExportPreset: "hd", removeWatermark: true } : { maxExportPreset: "default", removeWatermark: false },
  downloadBrandMark: (v: { removeWatermark: boolean }) => !v.removeWatermark,
  ownerExportStamp: async () => ({ brandMark: true, footerText: null }),
}));
vi.mock("@/lib/pips/queries", () => ({ getPipOverrides: async () => null }));
vi.mock("@/lib/cards/frame-profile-overrides", () => ({ getFrameProfileOverrides: async () => ({}) }));
vi.mock("@/lib/render/card-image", async (orig) => ({
  ...(await orig<typeof import("@/lib/render/card-image")>()),
  renderCardImage: state.render,
}));
vi.mock("@/lib/render/card-print", () => ({ renderCardPrint: state.print }));

import { GET } from "@/app/api/cards/[id]/png/route";
import { NextRequest } from "next/server";
import { CARD_LAYOUT_VERSION } from "@/lib/cards/layout-version";
import { RENDER_PRESETS } from "@/lib/render/card-image";

const RED = [0xe0, 0x10, 0x10] as const;
const BLUE = [0x10, 0x20, 0xd0] as const;
const GREY = [0x70, 0x70, 0x70] as const;

/** A card image with its TOP-LEFT quadrant red and the rest blue: where the
 *  red lands says which way it was turned. */
async function marked(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rgb = x < width / 2 && y < height / 2 ? RED : BLUE;
      data.set([...rgb, 255], (y * width + x) * 4);
    }
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

/** A plain portrait face (a battle's ▼ back). */
async function plain(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: { r: GREY[0], g: GREY[1], b: GREY[2], alpha: 1 } } }).png().toBuffer();
}

function row(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: ID,
    slug: "c",
    owner_id: "o",
    visibility: "public",
    updated_at: "2026-11-30T00:00:00Z",
    rendered_at: "2026-11-30T01:00:00Z",
    rendered_image_url: FRONT_BAKE,
    rendered_back_image_url: null,
    layout_version: CARD_LAYOUT_VERSION,
    title: "Invasion of Probe",
    cost: "{2}{G}",
    card_type: "battle",
    supertype: null,
    subtypes: ["Siege"],
    rarity: "uncommon",
    color_identity: ["green"],
    rules_text: "When this enters, search your library for a basic land card.",
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: "5",
    artist_credit: null,
    art_url: null,
    art_position: null,
    frame_style: { template: "battle", finish: "regular" },
    set_icon_url: null,
    set_icon_code: null,
    back_face: null,
    face_content: null,
    watermark: null,
    set_code: null,
    collector_number: null,
    lang: null,
    ...patch,
  };
}

/** A battle with a back of its own on the ▼ back body, baked on both faces. */
function battleWithBack() {
  return row({
    rendered_back_image_url: BACK_BAKE,
    back_face: {
      title: "Serra Faithkeeper",
      card_type: "creature",
      subtypes: ["Angel"],
      power: "4",
      toughness: "4",
      rules_text: "Flying, vigilance",
      frame_style: { template: "m15dfcback" },
      color_identity: ["white"],
    },
  });
}

/** Fire // Ice on the split frame (one picture: no face to flip to). */
function split() {
  return row({
    title: "Fire",
    cost: "{1}{R}",
    card_type: "instant",
    subtypes: [],
    color_identity: ["red"],
    rules_text: "Fire deals 2 damage divided as you choose among one or two targets.",
    defense: null,
    frame_style: { template: "split", finish: "regular" },
    back_face: { title: "Ice", cost: "{1}{U}", card_type: "instant", rules_text: "Tap target permanent.\nDraw a card." },
  });
}

async function download(query: string, headers: Record<string, string> = {}) {
  return GET(new NextRequest(`http://localhost/api/cards/${ID}/png?${query}`, { headers }), {
    params: Promise.resolve({ id: ID }),
  });
}

type Raw = { data: Buffer; width: number; height: number; format: string | undefined };

async function raw(res: Response): Promise<Raw> {
  expect(res.status).toBe(200);
  const buf = Buffer.from(await res.arrayBuffer());
  const meta = await sharp(buf).metadata();
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, format: meta.format };
}

/** The colour at a fraction of the image, as "red" / "blue" / "grey" (a
 *  JPEG's colours are near, never equal). */
function colourAt(img: Raw, fx: number, fy: number, left = 0, width = img.width): string {
  const x = left + Math.floor(fx * width);
  const y = Math.floor(fy * img.height);
  const i = (y * img.width + x) * 4;
  const [r, g, b] = [img.data[i], img.data[i + 1], img.data[i + 2]];
  if (r > 150 && b < 80) return "red";
  if (b > 150 && r < 80) return "blue";
  if (Math.abs(r - g) < 20 && Math.abs(g - b) < 20) return "grey";
  return `rgb(${r},${g},${b})`;
}

/** Upright = the landscape card turned ANTICLOCKWISE: its red top-left
 *  quadrant is now the BOTTOM-left (clockwise would put it top-right). */
function expectUpright(img: Raw, left = 0, width = img.width) {
  expect(colourAt(img, 0.25, 0.75, left, width)).toBe("red");
  expect(colourAt(img, 0.25, 0.25, left, width)).toBe("blue");
  expect(colourAt(img, 0.75, 0.25, left, width)).toBe("blue");
  expect(colourAt(img, 0.75, 0.75, left, width)).toBe("blue");
}

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", HOST);
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test_only");
  const frontBake = await marked(2100, 1500);
  const backBake = await plain(1500, 2100);
  state.fetched = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      state.fetched.push(url);
      const bytes = url.includes(".back.png") ? backBake : frontBake;
      return new Response(new Uint8Array(bytes), { status: 200, headers: { "content-type": "image/png" } });
    }),
  );
  // A live render at the preset's size: landscape on a landscape frame
  // (marked), portrait on any other (the ▼ back: grey).
  state.render.mockReset();
  state.render.mockImplementation(async (card: { frameStyle?: { template?: string } }, preset: "default" | "hd") => {
    const { width, height } = RENDER_PRESETS[preset];
    const landscape = card.frameStyle?.template === "battle" || card.frameStyle?.template === "split";
    return new Response(new Uint8Array(landscape ? await marked(height, width) : await plain(width, height)));
  });
  // renderCardPrint hands back the UPRIGHT file (lib/render/card-print.ts).
  state.print.mockReset();
  state.print.mockImplementation(async () => sharp(await marked(2100, 1500)).rotate(270).png().toBuffer());
  state.paid = false;
  state.card = row();
});

describe.each([
  ["battle", row],
  ["split", split],
] as const)("a %s downloads upright", (_label, make) => {
  beforeEach(() => {
    state.card = make();
  });

  it("free: the stored bake turned anticlockwise — round, square and JPEG, 750 × 1050", async () => {
    for (const query of ["preset=default&corners=round", "preset=default&corners=square", "preset=default&format=jpeg"]) {
      const img = await raw(await download(query));
      expect([img.width, img.height], query).toEqual([750, 1050]);
      expectUpright(img);
    }
    expect(state.render).not.toHaveBeenCalled();
    expect(state.fetched.every((url) => url === FRONT_BAKE)).toBe(true);
    const jpeg = await raw(await download("preset=default&format=jpeg"));
    expect(jpeg.format).toBe("jpeg");
  });

  it("paid: the live clean render turned anticlockwise — round, square and JPEG, 1500 × 2100", async () => {
    state.paid = true;
    for (const query of ["preset=hd&corners=round", "preset=hd&corners=square", "preset=hd&format=jpeg"]) {
      const img = await raw(await download(query));
      expect([img.width, img.height], query).toEqual([1500, 2100]);
      expectUpright(img);
    }
    expect(state.fetched).toEqual([]);
    expect(state.render).toHaveBeenCalledTimes(3);
  });

  it("print files arrive upright from the print path and are not turned again (800 ppi, bleed, MPC, print=1)", async () => {
    state.paid = true;
    for (const query of ["ppi=800&corners=square", "ppi=600&corners=square&bleed=1", "ppi=600&corners=square&bleed=mpc", "ppi=600&corners=square&print=1"]) {
      const img = await raw(await download(query));
      expect([img.width, img.height], query).toEqual([1500, 2100]);
      expectUpright(img);
    }
    expect(state.print).toHaveBeenCalledTimes(4);
    expect(state.render).not.toHaveBeenCalled();
  });

  it("the turn is in the ETag: a file saved before it never answers 304; the new tag does", async () => {
    const c = state.card as Record<string, unknown>;
    // origin/main's ETag inputs for this download, verbatim — what a
    // browser holding the landscape file sends back.
    const before = `W/"${createHash("sha1")
      .update([c.id, c.updated_at, c.rendered_at, c.layout_version, "default", "round", "wm", "", CARD_LAYOUT_VERSION, "null", "null"].join("|"))
      .digest("hex")
      .slice(0, 27)}"`;
    const res = await download("preset=default&corners=round");
    const tag = res.headers.get("etag")!;
    expect(tag).not.toBe(before);
    expect((await download("preset=default&corners=round", { "if-none-match": before })).status).toBe(200);
    expect((await download("preset=default&corners=round", { "if-none-match": tag })).status).toBe(304);
  });

  it("MakePlayingCards' file was upright already: the same bytes keep main's tag", async () => {
    state.paid = true;
    const c = state.card as Record<string, unknown>;
    // origin/main's inputs for ?ppi=600&corners=square&bleed=mpc (no preset
    // named: hd), verbatim.
    const mainMpcTag = `W/"${createHash("sha1")
      .update([c.id, c.updated_at, c.rendered_at, c.layout_version, "hd", "square", "print:600:mpc", "clean", "", CARD_LAYOUT_VERSION, "null", "null"].join("|"))
      .digest("hex")
      .slice(0, 27)}"`;
    const res = await download("ppi=600&corners=square&bleed=mpc");
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe(mainMpcTag);
    expect((await download("ppi=600&corners=square&bleed=mpc", { "if-none-match": mainMpcTag })).status).toBe(304);
    // Every other print file of it is new bytes: a new tag.
    const mainBleedTag = `W/"${createHash("sha1")
      .update([c.id, c.updated_at, c.rendered_at, c.layout_version, "hd", "square", "print:600:bleed", "clean", "", CARD_LAYOUT_VERSION, "null", "null"].join("|"))
      .digest("hex")
      .slice(0, 27)}"`;
    expect((await download("ppi=600&corners=square&bleed=1")).headers.get("etag")).not.toBe(mainBleedTag);
  });
});

describe("a battle's two faces", () => {
  beforeEach(() => {
    state.card = battleWithBack();
  });

  it("both faces are two portrait cards: the front turned upright, the ▼ back as it is (free: 750 + 30 + 750 × 1050)", async () => {
    const both = await raw(await download("preset=default&corners=round&faces=both"));
    expect([both.width, both.height]).toEqual([1530, 1050]);
    expect(state.fetched).toEqual([FRONT_BAKE, BACK_BAKE]);
    expectUpright(both, 0, 750);
    expect(colourAt(both, 0.5, 0.5, 780, 750)).toBe("grey");
    // Paid: two live renders at HD.
    state.paid = true;
    const hd = await raw(await download("preset=hd&corners=round&faces=both"));
    expect([hd.width, hd.height]).toEqual([3060, 2100]);
    expectUpright(hd, 0, 1500);
    expect(colourAt(hd, 0.5, 0.5, 1560, 1500)).toBe("grey");
  });

  it("the back alone is the portrait ▼ back, unturned, and keeps the tag a back always had", async () => {
    const back = await raw(await download("preset=default&corners=round&face=back"));
    expect([back.width, back.height]).toEqual([750, 1050]);
    expect(colourAt(back, 0.5, 0.5)).toBe("grey");
    const c = state.card as Record<string, unknown>;
    const mainBackTag = `W/"${createHash("sha1")
      .update([c.id, c.updated_at, c.rendered_at, c.layout_version, "default", "round", "face:back", "wm", "", CARD_LAYOUT_VERSION, "null", "null"].join("|"))
      .digest("hex")
      .slice(0, 27)}"`;
    expect((await download("preset=default&corners=round&face=back")).headers.get("etag")).toBe(mainBackTag);
  });

  it("a LEGACY back (drawn on the battle frame, landscape) downloads upright too", async () => {
    const legacy = battleWithBack();
    const { frame_style: _f, color_identity: _c, ...back } = legacy.back_face as Record<string, unknown>;
    void _f;
    void _c;
    state.card = { ...legacy, rendered_back_image_url: null, back_face: back };
    const img = await raw(await download("preset=default&corners=round&face=back"));
    expect(state.render).toHaveBeenCalledTimes(1);
    expect([img.width, img.height]).toEqual([750, 1050]);
    expectUpright(img);
  });
});

describe("a portrait card is untouched", () => {
  it("its bytes are the stored bake's, unturned", async () => {
    state.card = row({ frame_style: { template: "m15", finish: "regular" }, card_type: "creature", subtypes: [], defense: null });
    const portraitBake = await marked(1500, 2100);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(portraitBake), { status: 200, headers: { "content-type": "image/png" } })));
    const img = await raw(await download("preset=default&corners=round"));
    expect([img.width, img.height]).toEqual([750, 1050]);
    // Red still top-left: nothing turned.
    expect(colourAt(img, 0.25, 0.25)).toBe("red");
    expect(colourAt(img, 0.25, 0.75)).toBe("blue");
  });
});
