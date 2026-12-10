import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BACK_BAR_RAMP_LO,
  FOOT,
  GRAFT_RECTS,
  H,
  HOUSING,
  KEYS,
  MDFC_WALKER_TEMPLATES,
  MODAL_DARK_RATIO,
  PAIR_KEYS,
  RIM_BEND,
  W,
  backBarGains,
  bendEdgesAt,
  bendRim,
  bendSilverTop,
  bendSourceAt,
  bendTipShade,
  borderLeftOfDrop,
  channelRatio,
  graftShifted,
  housingWeightAt,
  inGraftRects,
  modalSourceOf,
  outsideGrafts,
  riderIdentity,
  stripWeightAt,
  tipLeftAt,
  toneBarsRgb,
  walkerBaseOf,
  withFlatLowerBand,
} from "@/scripts/lib/mdfc-walker.mjs";
import { MDFC_BACK_TONES } from "@/scripts/lib/cc-frames.mjs";
import { FETCHED_WEBP_TEMPLATES } from "@/scripts/lib/frame-objects.mjs";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { MDFC_STRIP_RIDER_BACK, MDFC_STRIP_RIDER_FRONT, getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 5.13c — the modal walker masters (scripts/build-mdfc-walker-frames.mjs,
// the recipe in scripts/lib/mdfc-walker.mjs): the pixel functions on
// synthetic canvases, the recipe's data, and — where local copies of the
// published masters exist (FRAMES_BUILD_DIR, .frames-cache or .frames-build,
// at the manifest's sha256; CI fetches them) — the masters themselves: the
// walker master's pixels everywhere outside the graft rects (a back's bars
// excepted), the modal master's strip inside the riders' cut (the published
// strip riders lie on them 1:1), the back's bars on the modal back's tone,
// the housing moved (+2, −27), the WebP's alpha the PNG's.
// ---------------------------------------------------------------------------

type Entry = { sha256: string; width: number; height: number };
const files = (manifestJson as { files: Record<string, Entry> }).files;
const TEMPLATES = Object.keys(MDFC_WALKER_TEMPLATES);
const DIRS = [process.env.FRAMES_BUILD_DIR, ".frames-cache", ".frames-build"].filter(Boolean).map((d) => path.resolve(d as string));

/** A local copy of a published object at the manifest's sha256, or null. */
function local(key: string): string | null {
  const want = files[key]?.sha256;
  if (!want) return null;
  for (const dir of DIRS) {
    const file = path.join(dir, key);
    if (fs.existsSync(file) && createHash("sha256").update(fs.readFileSync(file)).digest("hex") === want) return file;
  }
  return null;
}
const raw = async (file: string) => sharp(file).ensureAlpha().raw().toBuffer();
const canvas = (rgba: [number, number, number, number]) => {
  const b = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) b.set(rgba, i * 4);
  return b;
};
const at = (b: Buffer, x: number, y: number) => [...b.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
const luma = (p: number[]) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
function medianOf(b: Buffer, x0: number, y0: number, x1: number, y1: number): number[] {
  const ch: number[][] = [[], [], []];
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) for (let c = 0; c < 3; c++) ch[c].push(b[(y * W + x) * 4 + c]);
  return ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1]);
}

describe("the recipe", () => {
  it("two templates, seven colour keys, the walker master under the modal master's pieces", () => {
    expect(TEMPLATES).toEqual(["m15pwmdfcfront", "m15pwmdfcback"]);
    expect([...KEYS]).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    expect(walkerBaseOf("r")).toBe("m15pw/r");
    expect(modalSourceOf("m15pwmdfcfront", "r")).toBe("m15mdfcfront/r");
    expect(modalSourceOf("m15pwmdfcback", "c")).toBe("m15mdfcback/c");
    // The housing moves onto the walker's bar (print: dx +1…+4, dy −27…−28).
    expect([HOUSING.dx, HOUSING.dy]).toEqual([2, -27]);
  });

  it("every published master is in the manifest at 1500 × 2100, PNG and WebP — the ten split pairs too (TODO 5.13g); no hybrid, no crowned twins", () => {
    for (const t of TEMPLATES) {
      for (const key of [...KEYS, ...PAIR_KEYS]) {
        for (const ext of ["png", "webp"]) {
          const entry = files[`${t}/${key}.${ext}`];
          expect(entry, `${t}/${key}.${ext}`).toBeDefined();
          expect([entry.width, entry.height]).toEqual([W, H]);
        }
      }
      expect(Object.keys(files).filter((k) => k.startsWith(`${t}/`))).toHaveLength((KEYS.length + PAIR_KEYS.length) * 2);
      expect(getFrameProfile(t).twoColorMasters, t).toEqual(["split"]);
      expect(getFrameProfile(t).crownMasters, t).toBeUndefined();
    }
  });

  it("the strip riders are the plain modal bodies' own pieces — no pieces of their own", () => {
    expect(getFrameProfile("m15pwmdfcfront").overlays).toEqual([MDFC_STRIP_RIDER_FRONT]);
    expect(getFrameProfile("m15pwmdfcback").overlays).toEqual([MDFC_STRIP_RIDER_BACK]);
  });

  it("the back's bar gain is the modal back's dark ratio times MDFC_BACK_TONES' bar gain, per channel", () => {
    for (const key of KEYS) {
      const gains = backBarGains(key, MDFC_BACK_TONES);
      const tone = (MDFC_BACK_TONES as Record<string, { bars?: number }>)[key]?.bars ?? 1;
      gains.forEach((g, c) => expect(g, `${key}/${c}`).toBeCloseTo(MODAL_DARK_RATIO[key as keyof typeof MODAL_DARK_RATIO][c] * tone, 9));
      // Every channel darker, as a back's bars are.
      for (const g of gains) expect(g).toBeLessThan(1);
    }
    // The ramp starts 10 above each key's bar face.
    expect(BACK_BAR_RAMP_LO).toEqual({ w: 247, u: 215, b: 188, r: 220, g: 210, m: 197, c: 218 });
  });

  it("the tip's left edge and the bend's edges are the measured rows, linear between them, never stepping back", () => {
    expect(tipLeftAt(100)).toBeNull();
    expect(tipLeftAt(161)).toBe(42);
    expect(tipLeftAt(162.5)).toBeCloseTo(43, 9);
    expect(tipLeftAt(300)).toBeNull();
    expect(bendEdgesAt(176)).toEqual({ s: 65, r: 77 });
    expect(bendEdgesAt(201)).toEqual({ s: 95, r: 108 });
    expect(bendEdgesAt(500)).toEqual({ s: 106, r: 115 });
    // The outline (r − s) is print's 8–14 px; neither edge steps back a px
    // (a tooth), and at the zone's bottom they are the master's own (its
    // straight rim: outline from 106, red from 115).
    let last = { s: 0, r: 0 };
    for (let y = RIM_BEND.rows[0]; y < RIM_BEND.rows[1]; y++) {
      const e = bendEdgesAt(y);
      expect(e.r - e.s, String(y)).toBeGreaterThanOrEqual(7);
      expect(e.r - e.s, String(y)).toBeLessThanOrEqual(15);
      if (y >= 176) {
        expect(e.s, String(y)).toBeGreaterThanOrEqual(last.s);
        expect(e.r, String(y)).toBeGreaterThanOrEqual(last.r);
      }
      last = e;
    }
    expect(bendEdgesAt(RIM_BEND.rows[1] - 1)).toEqual({ s: 106, r: 115 });
    // The silver is read from the master's own straight rim rows, never past
    // its own outline (silverMaxX, mirrored), and the outline and red from
    // the profile row.
    expect(RIM_BEND.rows[0] + RIM_BEND.sourceDy).toBeGreaterThanOrEqual(228);
    for (let y = RIM_BEND.rows[0]; y < RIM_BEND.rows[1]; y++) {
      const edges = bendEdgesAt(y);
      for (let x = RIM_BEND.x0; x < edges.s - 2; x++) {
        const [sx, sy] = bendSourceAt(x, y, edges)!;
        expect(sy, `${x},${y}`).toBe(y + RIM_BEND.sourceDy);
        expect(sx, `${x},${y}`).toBeLessThanOrEqual(RIM_BEND.silverMaxX);
        expect(sx, `${x},${y}`).toBeGreaterThanOrEqual(RIM_BEND.x0);
      }
    }
  });
});

describe("the pixel functions on synthetic canvases", () => {
  it("toneBarsRgb multiplies each channel by its own gain under the mask, fades above the ramp, keeps alpha", () => {
    const img = canvas([200, 100, 50, 255]);
    const mask = canvas([0, 0, 0, 0]);
    mask.set([255, 255, 255, 255], (10 * W + 10) * 4);
    const toned = toneBarsRgb(img, [mask], [0.5, 0.25, 1], 230);
    expect(at(toned, 10, 10)).toEqual([100, 25, 50, 255]);
    expect(at(toned, 11, 10)).toEqual([200, 100, 50, 255]);
    // At or above the ramp's top, untouched.
    const light = canvas([255, 255, 255, 255]);
    expect(at(toneBarsRgb(light, [mask], [0.5, 0.5, 0.5], 230), 10, 10)).toEqual([255, 255, 255, 255]);
    expect(() => toneBarsRgb(img, [mask], [0.5, 0.5], 230)).toThrow(/gains/);
  });

  it("graftShifted reads the source moved by (dx, dy), lerps by weight premultiplied, and visits only its rect", () => {
    const dst = canvas([10, 10, 10, 255]);
    const src = canvas([0, 0, 0, 0]);
    src.set([200, 0, 0, 255], (100 * W + 50) * 4);
    const n = graftShifted(dst, src, { x0: 0, x1: 200, y0: 0, y1: 200 }, 2, -27, () => 1);
    // Target (52, 73) takes source (50, 100).
    expect(at(dst, 52, 73)).toEqual([200, 0, 0, 255]);
    expect(n).toBeGreaterThan(0);
    // A half weight over a transparent source: half the alpha, the colour kept.
    const d2 = canvas([100, 100, 100, 255]);
    graftShifted(d2, canvas([0, 0, 0, 0]), { x0: 0, x1: 1, y0: 0, y1: 1 }, 0, 0, () => 0.5);
    expect(at(d2, 0, 0)).toEqual([100, 100, 100, 128]);
  });

  it("the housing's weight: 1 inside the drop's disc and tip, 0 well outside, the bar's shade only on the bar's rows", () => {
    expect(housingWeightAt(139, 160)).toBe(1);
    expect(housingWeightAt(50, 160)).toBe(1);
    expect(housingWeightAt(30, 160)).toBe(0);
    expect(housingWeightAt(139, 60)).toBe(0);
    // Right of the disc on the bar's rows: the concave shade, fading out.
    expect(housingWeightAt(215, 160)).toBe(1);
    expect(housingWeightAt(240, 160)).toBe(0);
    // …never above or below the bar.
    expect(housingWeightAt(215, 90)).toBe(0);
  });

  it("the strip's weight: the Flipside mask's alpha, or the foot's rect", () => {
    const alpha = new Uint8Array(W * H);
    alpha[1900 * W + 300] = 255;
    alpha[1900 * W + 301] = 128;
    const weight = stripWeightAt(alpha);
    expect(weight(300, 1900)).toBe(1);
    expect(weight(301, 1900)).toBeCloseTo(128 / 255, 9);
    expect(weight(302, 1900)).toBe(0);
    expect(weight(FOOT.x0, FOOT.y0)).toBe(1);
    expect(weight(FOOT.x1, FOOT.y0)).toBe(0);
  });

  it("the flat lower band paints the band's own colour in the drop's lower circle only", () => {
    const modal = canvas([10, 20, 30, 255]);
    modal.set([239, 56, 39, 255], (161 * W + 205) * 4);
    const flat = withFlatLowerBand(modal);
    // The disc's lower band (r 61.5–72, within 40 px of the centre's column).
    expect(at(flat, 139, 228)).toEqual([239, 56, 39, 255]);
    // The ring (r < 61.5), the tip's band (far left) and the upper half: kept.
    expect(at(flat, 139, 215)).toEqual([10, 20, 30, 255]);
    expect(at(flat, 80, 200)).toEqual([10, 20, 30, 255]);
    expect(at(flat, 139, 92)).toEqual([10, 20, 30, 255]);
  });

  it("the bend paints print's three parts — the silver from the rows below, the outline and the red from the master's straight rim — inside its zone", () => {
    const base = canvas([0, 0, 0, 255]);
    const py = RIM_BEND.profileRow;
    const { profile } = RIM_BEND;
    const mark = (x: number, y: number, rgb: [number, number, number]) => base.set([...rgb, 255], (y * W + x) * 4);
    mark(profile.silverRamp[0], py, [101, 0, 0]);
    mark(profile.silverRamp[1], py, [102, 0, 0]);
    mark(profile.outlineIn[0], py, [103, 0, 0]);
    mark(profile.outlineIn[1], py, [104, 0, 0]);
    mark(profile.core, py, [40, 30, 20]);
    mark(profile.outlineOut, py, [105, 0, 0]);
    mark(profile.redIn, py, [106, 0, 0]);
    mark(profile.red, py, [239, 56, 39]);
    const y = 200;
    const { s: so, r } = bendEdgesAt(y);
    mark(70, y + RIM_BEND.sourceDy, [9, 99, 199]);
    const out = canvas([50, 50, 50, 255]);
    bendRim(out, base);
    expect(at(out, 70, y)).toEqual([9, 99, 199, 255]);
    expect(at(out, so - 2, y)).toEqual([101, 0, 0, 255]);
    expect(at(out, so - 1, y)).toEqual([102, 0, 0, 255]);
    expect(at(out, so, y)).toEqual([103, 0, 0, 255]);
    expect(at(out, so + 1, y)).toEqual([104, 0, 0, 255]);
    expect(at(out, so + 4, y)).toEqual([40, 30, 20, 255]);
    expect(at(out, r - 1, y)).toEqual([105, 0, 0, 255]);
    expect(at(out, r, y)).toEqual([106, 0, 0, 255]);
    expect(at(out, r + 5, y)).toEqual([239, 56, 39, 255]);
    // Past the red's reach, and outside the zone: untouched.
    expect(at(out, r + RIM_BEND.redReach, y)).toEqual([50, 50, 50, 255]);
    expect(at(out, 70, RIM_BEND.rows[1] + 1)).toEqual([50, 50, 50, 255]);
    expect(at(out, 70, RIM_BEND.rows[0] - 1)).toEqual([50, 50, 50, 255]);
    // Above the silver's tip the outline runs from x0 (no silver ramp
    // beside the border).
    expect(bendEdgesAt(166).s).toBeLessThan(RIM_BEND.x0);
    for (let x = RIM_BEND.x0; x < bendEdgesAt(166).r - 1; x++) expect(at(out, x, 166), String(x)).toEqual([40, 30, 20, 255]);
    // The last rows fade into what was there.
    const fading = at(out, 70, RIM_BEND.rows[1] - 1);
    expect(fading).not.toEqual([50, 50, 50, 255]);
    expect(fading).not.toEqual(at(base, 70, RIM_BEND.rows[1] - 1 + RIM_BEND.sourceDy));
  });

  it("the silver's tip is in shadow: shaded towards the outline's core near the border over its first rows, nowhere else", () => {
    const x = RIM_BEND.x0;
    const top = bendSilverTop(x);
    expect(top).toBeGreaterThanOrEqual(170);
    expect(top).toBeLessThanOrEqual(176);
    expect(bendTipShade(x, top)).toBeCloseTo(RIM_BEND.tipShade, 9);
    expect(bendTipShade(x, top + RIM_BEND.tipRows)).toBe(0);
    expect(bendTipShade(x + RIM_BEND.tipCols, top + 1)).toBe(0);
    expect(bendTipShade(x, top - 1)).toBe(0);
    expect(bendTipShade(x + 2, bendSilverTop(x + 2) + 1)).toBeLessThan(bendTipShade(x, top + 1));
    // Shaded in the bend: a bright silver reads darker at the tip.
    const base = canvas([200, 200, 200, 255]);
    base.set([30, 20, 10, 255], (RIM_BEND.profileRow * W + RIM_BEND.profile.core) * 4);
    const out = canvas([0, 0, 0, 255]);
    bendRim(out, base);
    expect(at(out, x, top)[0]).toBeLessThan(100);
    expect(at(out, x, top + RIM_BEND.tipRows)[0]).toBe(200);
  });

  it("the border fill blacks out what lies left of the drop on its rows, up to the drop", () => {
    const out = canvas([180, 180, 180, 255]);
    borderLeftOfDrop(out);
    const [y0, y1] = RIM_BEND.borderRows;
    // On its rows: every pixel from x0 the drop doesn't cover whole is pulled
    // to black by (1 − the drop's weight); the drop itself is untouched.
    for (let y = y0; y < y1; y++) {
      for (let x = RIM_BEND.x0; x < GRAFT_RECTS.housing.x1; x++) {
        const w = housingWeightAt(x - HOUSING.dx, y - HOUSING.dy);
        if (w >= 1) {
          expect(at(out, x, y), `${x},${y}`).toEqual([180, 180, 180, 255]);
          break;
        }
        expect(at(out, x, y)[0], `${x},${y}`).toBe(Math.round(180 * w));
      }
    }
    // Its rows end where the bend's start.
    expect(y1).toBe(RIM_BEND.rows[0]);
    expect(at(out, 62, y0 - 1)).toEqual([180, 180, 180, 255]);
    expect(at(out, 62, y1)).toEqual([180, 180, 180, 255]);
  });

  it("outsideGrafts counts any change outside the rects (a back's bars excepted)", () => {
    const a = canvas([1, 2, 3, 255]);
    const b = Buffer.from(a);
    b[(1000 * W + 700) * 4] = 9;
    expect(outsideGrafts(b, a)).toBe(1);
    const c = Buffer.from(a);
    c[(100 * W + 100) * 4] = 9;
    expect(inGraftRects(100, 100)).toBe(true);
    expect(outsideGrafts(c, a)).toBe(0);
    const mask = canvas([0, 0, 0, 0]);
    mask[(1000 * W + 700) * 4 + 3] = 255;
    expect(outsideGrafts(b, a, [mask])).toBe(0);
    // (Three full-size canvas passes: slow on a loaded machine.)
  }, 60_000);

  it("riderIdentity counts the cut's pixels that are not the modal master's", () => {
    const a = canvas([1, 2, 3, 255]);
    const b = Buffer.from(a);
    const inside = new Uint8Array(W * H);
    inside[5] = 1;
    expect(riderIdentity(b, a, inside)).toBe(0);
    b[5 * 4] = 7;
    expect(riderIdentity(b, a, inside)).toBe(1);
  });

  it("channelRatio is the median of back ÷ front per channel", () => {
    const front = canvas([200, 100, 50, 255]);
    const back = canvas([100, 25, 50, 255]);
    const ratio = channelRatio(front, back, { x0: 0, x1: 10, y0: 0, y1: 10 });
    expect(ratio.map((r) => r.median)).toEqual([0.5, 0.25, 1]);
    expect(ratio.map((r) => r.iqr)).toEqual([0, 0, 0]);
  });
});

// The published masters (CI: frames-fetch from the dev bucket before the
// promote, production's after).
const have = TEMPLATES.every((t) => KEYS.every((k) => local(`${t}/${k}.png`))) && KEYS.every((k) => local(`m15pw/${k}.png`) && local(`m15mdfcfront/${k}.png`) && local(`m15mdfcback/${k}.png`));
const run = have ? it : it.skip;

describe("the published masters", () => {
  run("are the walker master outside the grafts (a back's bars excepted), with the walker's corners and alpha there", async () => {
    for (const t of TEMPLATES) {
      for (const key of KEYS) {
        const out = await raw(local(`${t}/${key}.png`)!);
        const pw = await raw(local(`m15pw/${key}.png`)!);
        let differs = 0;
        let barsMoved = 0;
        for (let p = 0; p < W * H; p++) {
          const x = p % W;
          const y = (p - x) / W;
          if (inGraftRects(x, y)) continue;
          const o = p * 4;
          if (out[o] === pw[o] && out[o + 1] === pw[o + 1] && out[o + 2] === pw[o + 2] && out[o + 3] === pw[o + 3]) continue;
          // A back may differ only in colour (its bars), never in alpha, and
          // only on the bars' rows.
          const onBars = (y >= 60 && y < 215) || (y >= 1165 && y < 1310);
          if (MDFC_WALKER_TEMPLATES[t as keyof typeof MDFC_WALKER_TEMPLATES].role === "back" && out[o + 3] === pw[o + 3] && onBars) barsMoved++;
          else differs++;
        }
        expect(differs, `${t}/${key}`).toBe(0);
        if (t === "m15pwmdfcfront") expect(barsMoved, `${t}/${key}`).toBe(0);
        else expect(barsMoved, `${t}/${key}`).toBeGreaterThan(250_000);
      }
    }
  }, 300_000);

  run("the back's bars sit on the published modal back's bar tone (±2 per channel), the front's are the walker's", async () => {
    for (const key of KEYS) {
      const back = await raw(local(`m15pwmdfcback/${key}.png`)!);
      const front = await raw(local(`m15pwmdfcfront/${key}.png`)!);
      const pw = await raw(local(`m15pw/${key}.png`)!);
      const modal = await raw(local(`m15mdfcback/${key}.png`)!);
      // The title bar's face right of the name (walker rows 95–175; the
      // modal master's 27 px lower) and the type bar's.
      const ours = medianOf(back, 1000, 95, 1150, 175);
      const theirs = medianOf(modal, 1000, 122, 1150, 202);
      // (`c` is a stand-in on two different colourless frames — the walker's
      // silver artifact walker, the modal pack's warm see-through grey — so
      // only the gain rule below holds it.)
      if (key !== "c") ours.forEach((v, c) => expect(Math.abs(v - theirs[c]), `${key}/${c}: ${ours} vs ${theirs}`).toBeLessThanOrEqual(2));
      // The type bar: the walker's own type bar at the same gain (the modal
      // pack's type bar is lighter than its title bar on its FRONT too —
      // M15's — so the walker's, whose two bars are one tone, keeps that).
      const gains = backBarGains(key, MDFC_BACK_TONES);
      const type = medianOf(back, 1000, 1200, 1150, 1280);
      const expected = medianOf(pw, 1000, 1200, 1150, 1280).map((v, c) => Math.min(255, v * gains[c]));
      type.forEach((v, c) => expect(Math.abs(v - expected[c]), `${key}/${c} type: ${type} vs ${expected}`).toBeLessThanOrEqual(2));
      expect(medianOf(front, 1000, 95, 1150, 175)).toEqual(medianOf(pw, 1000, 95, 1150, 175));
      expect(luma(ours)).toBeLessThan(luma(medianOf(pw, 1000, 95, 1150, 175)));
    }
  }, 300_000);

  run("the strip is the modal master's own inside the riders' cut, so the published pieces lie on it 1:1", async () => {
    // The riders' cut is the Flipside mask's interior (5.1c): read back from
    // the published PIECE's alpha, in its box.
    for (const t of TEMPLATES) {
      const rider = t === "m15pwmdfcfront" ? MDFC_STRIP_RIDER_FRONT : MDFC_STRIP_RIDER_BACK;
      const folder = rider.assetPathTemplate.replace(/^\/frames\//, "").replace(/\/\{key\}\.png$/, "");
      for (const key of KEYS) {
        const piecePath = local(`${folder}/${key}.png`);
        if (!piecePath) continue;
        const out = await raw(local(`${t}/${key}.png`)!);
        const { data: piece, info } = await sharp(piecePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const x0 = Math.round((rider.rect.leftPct / 100) * W);
        const y0 = Math.round((rider.rect.topPct / 100) * H);
        let checked = 0;
        let off = 0;
        for (let y = 0; y < info.height; y++) {
          for (let x = 0; x < info.width; x++) {
            const s = (y * info.width + x) * 4;
            if (piece[s + 3] === 0) continue;
            checked++;
            const o = ((y0 + y) * W + x0 + x) * 4;
            if (out[o] !== piece[s] || out[o + 1] !== piece[s + 1] || out[o + 2] !== piece[s + 2] || out[o + 3] !== piece[s + 3]) off++;
          }
        }
        expect(checked, `${t}/${key}`).toBeGreaterThan(50_000);
        expect(off, `${t}/${key}`).toBe(0);
      }
    }
  }, 300_000);

  run("the housing is the modal master's moved (+2, −27): its ▲ / ▲▼ and white ring land on the walker's bar", async () => {
    for (const t of TEMPLATES) {
      for (const key of KEYS) {
        const out = await raw(local(`${t}/${key}.png`)!);
        const modal = await raw(local(`${modalSourceOf(t, key)}.png`)!);
        // The drop's disc inside the ring (r ≤ 56) is the modal master's,
        // pixel for pixel, at its moved place.
        let off = 0;
        for (let y = 110; y < 210; y++) {
          for (let x = 90; x < 190; x++) {
            if (Math.hypot(x + 0.5 - HOUSING.cx, y + 0.5 - HOUSING.cy) > 56) continue;
            const o = ((y + HOUSING.dy) * W + x + HOUSING.dx) * 4;
            const s = (y * W + x) * 4;
            if (out[o] !== modal[s] || out[o + 1] !== modal[s + 1] || out[o + 2] !== modal[s + 2] || out[o + 3] !== modal[s + 3]) off++;
          }
        }
        expect(off, `${t}/${key}`).toBe(0);
        // The drop's white ring row crosses the walker's bar (77–192).
        expect(HOUSING.cy + HOUSING.dy).toBeGreaterThan(77);
        expect(HOUSING.cy + HOUSING.dy).toBeLessThan(192);
      }
    }
  }, 300_000);

  run("left of the strip's chevron the box's window ends at the strip's top; right of it, at the walker's 1921", async () => {
    for (const t of TEMPLATES) {
      const out = await raw(local(`${t}/r.png`)!);
      // Over the strip: opaque from 1866 down (the strip), the window above.
      expect(at(out, 400, 1860)[3]).toBe(0);
      expect(at(out, 400, 1880)[3]).toBe(255);
      // Right of the chevron: the window to ~1920, as every walker.
      expect(at(out, 900, 1900)[3]).toBe(0);
      expect(at(out, 900, 1930)[3]).toBe(255);
    }
  }, 300_000);

  run("each WebP's alpha is its PNG's — every WebP on disk (frames-fetch fetches them: never a silent skip)", async () => {
    // CI's build dir is frames-fetch's: PNGs, plus the WebPs of
    // FETCHED_WEBP_TEMPLATES — these two templates among them.
    for (const t of TEMPLATES) expect(FETCHED_WEBP_TEMPLATES, t).toContain(t);
    for (const t of TEMPLATES) {
      // (…and the ten split pairs, TODO 5.13g.)
      for (const key of [...KEYS, ...PAIR_KEYS]) {
        const png = local(`${t}/${key}.png`)!;
        const webp = local(`${t}/${key}.webp`);
        if (!webp) {
          throw new Error(`${t}/${key}.webp is not on disk at the manifest's sha256 beside its PNG — run node scripts/frames-fetch.mjs (it fetches FETCHED_WEBP_TEMPLATES' WebPs) or rebuild the masters`);
        }
        const a = await raw(png);
        const b = await raw(webp);
        let off = 0;
        for (let i = 3; i < a.length; i += 4) if (a[i] !== b[i]) off++;
        expect(off, `${t}/${key}`).toBe(0);
      }
    }
  }, 300_000);
});

// (The graft rects the builder holds every master to.)
describe("the graft rects", () => {
  it("cover the housing's reach on the walker and the strip with its foot", () => {
    const { housing, strip } = GRAFT_RECTS;
    // The housing's disc and bar shade, moved; the bend; the border fill.
    expect(housing.x0).toBeLessThanOrEqual(HOUSING.cx - HOUSING.radius + HOUSING.dx - 30);
    expect(housing.x1).toBeGreaterThanOrEqual(HOUSING.cx + HOUSING.barRadius + HOUSING.dx + HOUSING.barFeather);
    expect(housing.y1).toBeGreaterThanOrEqual(RIM_BEND.rows[1]);
    expect(strip.x0).toBeLessThanOrEqual(FOOT.x0);
    expect(strip.y1).toBeGreaterThanOrEqual(FOOT.y1);
  });
});
