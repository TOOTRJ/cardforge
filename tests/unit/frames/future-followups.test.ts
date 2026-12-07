import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { FUTURE_TEXTLESS_GROWTH_PX as PROFILE_GROWTH, getFrameProfile } from "@/lib/cards/template-layout";
import {
  FUTURE_BORDER_BAND,
  FUTURE_LAND_RECIPE,
  FUTURE_MASTER_OF,
  FUTURE_TEXTLESS_GROWTH_PX,
  FUTURE_TEXTLESS_RECIPE,
  FUTURE_TEXTLESS_SOURCE,
  FUTURE_TONES,
  futureMasterPass,
} from "@/scripts/lib/future-2007.mjs";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The futureshifted frame's follow-ups (TODO 4.15b / 4.15c): the lilac
// colourless frame (Card Conjurer's, through the importer), and PipGlyph's
// OWN derivations of the published masters (scripts/build-future-frames.mjs,
// the numbers in scripts/lib/future-2007.mjs): the land body in its colours
// and the full-art textless body. The recipe half runs everywhere; the
// master half reads the published masters (FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them) and skips without them.
// ---------------------------------------------------------------------------

const W = 1500;
const H = 2100;
const manifest = (manifestJson as { files: Record<string, { sha256: string }> }).files;
const provenance = provenanceJson as Record<string, { converter?: string; colors?: Record<string, string[]>; template?: string }>;
const PAIRS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];

describe("the lilac colourless frame and the artifact frame (TODO 4.15b)", () => {
  it("builds `c` from the pack's lilac frame and `a` from its artifact frame", () => {
    expect(FUTURE_MASTER_OF.future).toEqual({ w: "W", u: "U", b: "B", r: "R", g: "G", c: "C", m: "M", a: "A" });
    // Its title bar and box toned onto Ghostfire (FUT #115), its see-through
    // field kept as drawn (an identity tone).
    expect(FUTURE_TONES.C.body.from).toEqual(FUTURE_TONES.C.body.to);
    expect(FUTURE_TONES.C.text.to[2]).toBeGreaterThan(FUTURE_TONES.C.text.to[0]);
  });

  it("a colourless artifact paints `a` — the bytes `c` held — and its plate; any other colourless card the see-through lilac `c`", () => {
    const profile = getFrameProfile("future");
    expect(profile.artifactMasterKeys).toEqual({ c: "a" });
    expect(profile.artifactPlateKeys).toEqual({ c: "a" });
    expect(profile.underFrameArt).toMatchObject({ colors: ["c"] });
    // ONE picture under the whole frame (the window's slot is the rect).
    expect(profile.underFrameArt?.artSlot).toEqual(profile.underFrameArt?.rect);
    // The land and the textless body keep their own `c`.
    expect(getFrameProfile("futureland").artifactMasterKeys).toBeUndefined();
    expect(getFrameProfile("futuretextless").artifactMasterKeys).toBeUndefined();
    expect(getFrameProfile("futuretextless").artifactPlateKeys).toEqual({ c: "a" });
  });

  it("sets the lilac master's corners black — the pack's veil runs out past its border — and leaves every other master as it was", () => {
    const make = () => {
      const m = new Uint8Array(W * H * 4);
      for (let p = 0; p < W * H; p += 1) m.set([0, 0, 0, 255], p * 4);
      // The veil in a corner, the frame inside the band.
      m.set([120, 128, 136, 255], (11 * W + 29) * 4);
      m.set([200, 200, 200, 255], (500 * W + 700) * 4);
      return m;
    };
    const lilac = make();
    futureMasterPass(lilac, W, H, "c");
    expect([...lilac.subarray((11 * W + 29) * 4, (11 * W + 29) * 4 + 4)]).toEqual([0, 0, 0, 255]);
    expect([...lilac.subarray((500 * W + 700) * 4, (500 * W + 700) * 4 + 4)]).toEqual([200, 200, 200, 255]);
    const artifact = make();
    futureMasterPass(artifact, W, H, "a");
    expect([...artifact.subarray((11 * W + 29) * 4, (11 * W + 29) * 4 + 4)]).toEqual([120, 128, 136, 255]);
    expect(FUTURE_BORDER_BAND).toEqual({ x0: 69, x1: 1431, y0: 70, y1: 2030 });
  });
});

describe("the land body in its colours (TODO 4.15b)", () => {
  it("is the five one-colour lands and the ten pairs, blended left to right across one ramp", () => {
    expect(FUTURE_LAND_RECIPE.pairs).toEqual(PAIRS);
    expect(FUTURE_LAND_RECIPE.ramp).toEqual([240, 1380, "smooth"]);
    // The stone's lines: the shared lines of the plain land and the spell
    // masters — the artifact frame `a`, never the see-through lilac `c`.
    expect(FUTURE_LAND_RECIPE.lineMasters).toContain("future/a");
    expect(FUTURE_LAND_RECIPE.lineMasters).not.toContain("future/c");
    // Each colour's box is a GAIN of the plain land's paper: darker on every
    // channel (the black box all but flat).
    for (const [key, to] of Object.entries(FUTURE_LAND_RECIPE.box.to)) {
      for (let c = 0; c < 3; c += 1) expect(to[c], key).toBeLessThan(FUTURE_LAND_RECIPE.box.from[c]);
    }
    // The importer builds only the plain land and its stand-in.
    const def = (provenance.futureland ?? {}) as { colors?: Record<string, string[]> };
    for (const key of ["w", "u", "b", "r", "g"]) expect(String(def.colors?.[key]), key).toMatch(/NOT IMPORTED/);
  });

  it("prints its rules white on the dark boxes, dark on the light ones (FUT #175–179)", () => {
    const land = getFrameProfile("futureland");
    expect(land.twoColorMasters).toEqual(["split"]);
    expect(land.twoColorForLands).toBe(true);
    const light = Object.keys(land.rules.inkByColorKey ?? {}).sort();
    // Printed: Graven Cairns (br), Grove (rg), River of Tears (ub) white;
    // Horizon Canopy (gw), Nimbus Maze (wu) dark.
    expect(light).toEqual(["bg", "br", "gu", "rg", "ub", "ur", "wb"]);
    for (const pair of ["wu", "gw", "rw"]) expect(land.rules.inkByColorKey?.[pair as "wu"], pair).toBeUndefined();
  });
});

describe("the full-art textless body (TODO 4.15c)", () => {
  it("grows the window 546 px — the profile's type bar moves with it", () => {
    expect(FUTURE_TEXTLESS_GROWTH_PX).toBe(FUTURE_TEXTLESS_RECIPE.periodOut * FUTURE_TEXTLESS_RECIPE.periods);
    expect(FUTURE_TEXTLESS_GROWTH_PX).toBe(546);
    expect(PROFILE_GROWTH).toBe(FUTURE_TEXTLESS_GROWTH_PX);
    const future = getFrameProfile("future");
    const textless = getFrameProfile("futuretextless");
    expect((textless.type.rect.topPct - future.type.rect.topPct) * 21).toBeCloseTo(546, 6);
    expect(textless.textless).toBe(true);
    expect(textless.textlessTypeLine).toBe(true);
    // The art runs to the type bar's foot (1320 + 546).
    expect(((textless.artSlot.topPct + textless.artSlot.heightPct) / 100) * H).toBeCloseTo(1866, 6);
    // Nine sockets: the regular frame's first four, two down the grown
    // column, the lower arc's three moved down.
    expect(textless.costArc?.sockets).toHaveLength(9);
    // The P/T plate and its value stay where the regular frame's are.
    expect(textless.pt).toEqual(future.pt);
    expect(FUTURE_TEXTLESS_SOURCE.c).toBe("future/a");
  });
});

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const DERIVED = [
  ...["w", "u", "b", "r", "g", ...PAIRS].map((k) => `futureland/${k}.png`),
  ...["w", "u", "b", "r", "g", "c", "m"].map((k) => `futuretextless/${k}.png`),
  "future/a.png",
  "future/c.png",
];
const published = haveBucketMasters(DERIVED);

describe.runIf(published)("the published follow-up masters", { timeout: 240_000 }, () => {
  const raw = async (key: string) => {
    const { data, info } = await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height], key).toEqual([W, H]);
    return data;
  };
  const px = (d: Buffer, x: number, y: number) => [...d.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];

  it("are the manifest's bytes and keep the black border, the window and the card's corner", async () => {
    for (const key of DERIVED) {
      expect(sha(bucketMaster(key)!), key).toBe(manifest[key].sha256);
      const d = await raw(key);
      expect(px(d, 0, 0)[3], key).toBe(0);
      for (const [x, y] of [[750, 30], [30, 1000], [1470, 1000], [750, 2070]]) {
        const [r, g, b, a] = px(d, x, y);
        expect(a, `${key} ${x},${y}`).toBe(255);
        expect(Math.max(r, g, b), `${key} ${x},${y}`).toBeLessThan(40);
      }
      expect(px(d, 751, 697)[3], key).toBe(0);
    }
  });

  it("the lilac `c` is see-through inside its border; `a` is opaque there", async () => {
    const [c, a] = [await raw("future/c.png"), await raw("future/a.png")];
    // The field below the text box: the lilac veil (α 0.6), the artifact
    // frame's metal (opaque).
    expect(px(c, 700, 1960)[3]).toBeLessThan(200);
    expect(px(a, 700, 1960)[3]).toBe(255);
  });

  it("a pair's left edge is its first colour's, its right edge its second's", async () => {
    const [rg, r, g] = [await raw("futureland/rg.png"), await raw("future/r.png"), await raw("future/g.png")];
    // The socket column (x 120) and the right rim beside the type bar (x 1400,
    // past the bar's reach); the window's rim above is the land's stone.
    expect(px(rg, 120, 600)).toEqual(px(r, 120, 600));
    expect(px(rg, 1400, 1250)).toEqual(px(g, 1400, 1250));
  });

  it("the textless body's window runs down to its type bar", async () => {
    const d = await raw("futuretextless/w.png");
    // Inside the grown window (rows the regular frame's box held).
    for (const y of [1100, 1400, 1600]) expect(px(d, 751, y)[3], `row ${y}`).toBe(0);
    // Under the type bar: the opaque body.
    expect(px(d, 700, 1950)[3]).toBe(255);
  });

  it("are recorded in provenance by their build", () => {
    expect(provenance.futurelandcolours?.converter).toBe("scripts/build-future-frames.mjs --only lands");
    expect(provenance.futuretextless?.converter).toBe("scripts/build-future-frames.mjs --only textless");
    expect(Object.keys(provenance.futurelandcolours?.colors ?? {}).sort()).toEqual([...["w", "u", "b", "r", "g"], ...PAIRS].sort());
  });
});
