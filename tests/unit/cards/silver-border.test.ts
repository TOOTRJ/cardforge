import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  NEW_CARD_ANATOMY,
  anatomyDefaults,
  applyFrameAnatomyPatch,
  frameBorderColorsOf,
  importedAnatomy,
  importedFormAnatomy,
  newCardFrameStyle,
  normalizeAnatomy,
  storedAnatomyOf,
} from "@/lib/cards/anatomy";
import { CARD_BORDER_COLORS, cardBorderCorners, cardBorderDataUrl, cardBorderRgb, resolveCardBorder } from "@/lib/cards/card-border";
import { SILVER_BORDER_HEX, SILVER_BORDER_RGB, silverBorderDataUrl, silverBorderSvg } from "@/lib/cards/silver-border";
import { M15_SILVER_CROWNED_PATH, M15_SILVER_PATH } from "@/lib/cards/silver-border-m15";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { whiteBorderSvg } from "@/lib/cards/white-border";
import { frameAnatomyPatchFor } from "@/lib/creator/revise";
import { frameAnatomyPatchSchema, frameStyleSchema } from "@/lib/validation/card";
import { CARD_BORDER_VALUES, FRAME_TEMPLATE_VALUES, type ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.78 — the silver border, the pure rules. An ADDITION, opt-in per
// card: `frame_style.border` "silver". What holds:
//   • silver is declared on the 1997 and 2003 frames (the white border's
//     ring and keyline, in silver) and on the 2015 frame's m15, m15artifact
//     and m15land (the traced shape: the black border eroded by 4 px, the
//     bottom foot left black) — nowhere else;
//   • the 2015 shape is what scripts/build-silver-border-path.mjs traces off
//     the published masters (checked when the frame cache is present), and it
//     never covers a frame pixel, keeps the 4 px line, and leaves the bottom
//     border black;
//   • a NEW card starts black, the save keeps "silver" only where it is
//     drawn, an edit flips it through frame_anatomy, an import follows its
//     printing; one silver, screen and print.
// Real bakes: tests/unit/render/silver-border-bake.test.tsx; the preview and
// the creator: silver-border-preview.test.tsx; imports: silver-border-import.
// ---------------------------------------------------------------------------

const RING = ["retro", "retroland", "modern", "modernland"];
const M15 = ["m15", "m15artifact", "m15land"];
const SCOPE = [...RING, ...M15];

describe("where the silver border is declared", () => {
  it("on the old frames' four and the 2015 frame's three PROFILES entries", () => {
    expect(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).silverBorder)).toEqual(FRAME_TEMPLATE_VALUES.filter((t) => SCOPE.includes(t)));
    for (const t of RING) {
      expect(getFrameProfile(t).silverBorder, t).toEqual({ shape: "ring", ...getFrameProfile(t).whiteBorder });
      expect(frameBorderColorsOf(t), t).toEqual(["white", "gold", "silver"]);
    }
    for (const t of M15) {
      expect(getFrameProfile(t).silverBorder, t).toEqual({ shape: "m15" });
      expect(frameBorderColorsOf(t), t).toEqual(["silver"]);
    }
    for (const t of ["agclassic", "m15borderless", "m15nyx", "m15token", "m15pw", "split", "retroreprint"]) expect(frameBorderColorsOf(t), t).not.toContain("silver");
  });
});

describe("the drawing", () => {
  it("on the old frames: the white border's two rings, the white swapped for silver", () => {
    const slot = getFrameProfile("retro").silverBorder!;
    const white = getFrameProfile("retro").whiteBorder!;
    expect(silverBorderSvg(slot)).toBe(whiteBorderSvg(white).replace('fill="#ececea"', `fill="${SILVER_BORDER_HEX}"`));
    expect(SILVER_BORDER_HEX).toBe("#a2adb6");
    expect([...SILVER_BORDER_RGB]).toEqual([0xa2, 0xad, 0xb6]);
  });

  it("on the 2015 frame: ONE path — the crowned one when the card draws its crown", () => {
    const slot = { shape: "m15" } as const;
    expect(silverBorderSvg(slot)).toContain(`<path fill="#a2adb6" d="${M15_SILVER_PATH}"/>`);
    expect(silverBorderSvg(slot, false, true)).toContain(`d="${M15_SILVER_CROWNED_PATH}"`);
    expect(M15_SILVER_CROWNED_PATH).not.toBe(M15_SILVER_PATH);
    // A ring has no crown to follow.
    const ring = getFrameProfile("modern").silverBorder!;
    expect(silverBorderSvg(ring, false, true)).toBe(silverBorderSvg(ring));
  });

  it("goes through the one door: one silver on screen and in print, the corners it reaches", () => {
    const m15 = resolveCardBorder(getFrameProfile("m15"), { border: "silver" })!;
    expect(m15.color).toBe("silver");
    expect(cardBorderDataUrl(m15)).toBe(silverBorderDataUrl({ shape: "m15" }));
    expect(cardBorderDataUrl(m15, false, "print")).toBe(cardBorderDataUrl(m15));
    expect(cardBorderDataUrl(m15, false, "screen", true)).toBe(silverBorderDataUrl({ shape: "m15" }, false, true));
    expect([...cardBorderRgb(m15, "print")]).toEqual([...SILVER_BORDER_RGB]);
    expect(cardBorderCorners(m15)).toEqual([true, true, false, false]);
    expect(cardBorderCorners(resolveCardBorder(getFrameProfile("retro"), { border: "silver" })!)).toEqual([true, true, true, true]);
    expect(CARD_BORDER_COLORS).toEqual(["white", "gold", "silver"]);
    expect(CARD_BORDER_VALUES).toEqual(["black", "white", "gold", "silver"]);
    for (const style of [{}, { border: "Silver" }, { border: "yellow" }]) expect(resolveCardBorder(getFrameProfile("m15"), style), JSON.stringify(style)).toBeNull();
    // White and gold are never the 2015 frame's.
    expect(resolveCardBorder(getFrameProfile("m15"), { border: "white" })).toBeNull();
    expect(resolveCardBorder(getFrameProfile("m15"), { border: "gold" })).toBeNull();
  });

  // The shape against the published masters (FRAMES_BUILD_DIR / .frames-cache).
  const cache = [process.env.FRAMES_BUILD_DIR, ".frames-cache", ".frames-build"].find((dir) => dir && fs.existsSync(path.join(dir, "m15", "g.png")));
  it.runIf(Boolean(cache))("is what the generator traces off the published masters today", () => {
    execFileSync(process.execPath, ["scripts/build-silver-border-path.mjs", "--check"], {
      env: { ...process.env, FRAMES_BUILD_DIR: path.resolve(cache!) },
      stdio: "pipe",
    });
  }, 600_000);

  it.runIf(Boolean(cache))("never covers the frame, keeps the 4 px line round it and round the crown, and leaves the bottom black", async () => {
    const raster = async (d: string) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2100" width="1500" height="2100"><path fill="#fff" d="${d}"/></svg>`;
      const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return (x: number, y: number) => data[(y * 1500 + x) * 4 + 3] > 127;
    };
    const plain = await raster(M15_SILVER_PATH);
    const crowned = await raster(M15_SILVER_CROWNED_PATH);
    const master = await sharp(path.join(cache!, "m15", "g.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const luma = (x: number, y: number) => {
      const i = (y * 1500 + x) * 4;
      return 0.2126 * master.data[i] + 0.7152 * master.data[i + 1] + 0.0722 * master.data[i + 2];
    };
    // Mid-left / mid-right / top: silver to the 4 px line, the master's black under the line.
    expect([plain(53, 1050), plain(54, 1050)]).toEqual([true, false]);
    for (let x = 54; x < 58; x++) expect(luma(x, 1050), `left line ${x}`).toBeLessThan(13);
    expect([plain(1500 - 54, 1050), plain(1500 - 53, 1050)]).toEqual([false, true]);
    expect([plain(750, 54), plain(750, 55)]).toEqual([true, false]);
    // No silver over a frame pixel anywhere above the foot.
    for (let y = 0; y < 1848; y += 3) {
      for (let x = 0; x < 1500; x += 3) {
        if (plain(x, y)) expect(luma(x, y), `${x},${y}`).toBeLessThan(13);
      }
    }
    // The bottom border is the foot's: no silver below 1830 at the sides or
    // anywhere in the bottom strip; the foot's edge leaves the card's side at
    // y ≈ 1586.
    for (const x of [2, 30, 60, 100, 750, 1440, 1497]) for (const y of [1860, 1960, 2050, 2095]) expect(plain(x, y), `${x},${y}`).toBe(false);
    expect([plain(0, 1580), plain(0, 1600)]).toEqual([true, false]);
    expect([plain(30, 1720), plain(30, 1780)]).toEqual([true, false]);
    // The crown rises into the border: the crowned path leaves its apex
    // (x 727–772 from row 42) and the 4 px round it clear, the plain one covers it.
    expect(plain(750, 40)).toBe(true);
    expect(crowned(750, 40)).toBe(false);
    expect(crowned(750, 36)).toBe(true);
    expect(crowned(100, 30)).toBe(true);
  }, 120_000);
});

describe("the choice", () => {
  it("a new card starts BLACK; the save keeps \"silver\" on the seven frames only", () => {
    expect("border" in NEW_CARD_ANATOMY).toBe(false);
    for (const t of FRAME_TEMPLATE_VALUES) expect("border" in anatomyDefaults(t), t).toBe(false);
    for (const t of SCOPE) expect(normalizeAnatomy({ border: "silver" }, t, "creature"), t).toEqual({ border: "silver" });
    for (const t of FRAME_TEMPLATE_VALUES.filter((v) => !SCOPE.includes(v))) expect(normalizeAnatomy({ border: "silver" }, t, "creature"), t).toEqual({});
    // White and gold stay the old frames' alone.
    for (const t of M15) expect(normalizeAnatomy({ border: "gold" }, t, "creature"), t).toEqual({});
    expect(storedAnatomyOf({ border: "silver" })).toEqual({ border: "silver" });
  });

  it("an edit flips it through frame_anatomy alone", () => {
    const stored = { frameStyle: { template: "m15", finish: "regular" }, colorIdentity: ["red"] as const, cardType: "creature" };
    expect(applyFrameAnatomyPatch(stored, { border: "silver" })).toMatchObject({ ok: true, frameStyle: { template: "m15", finish: "regular", border: "silver" } });
    expect(applyFrameAnatomyPatch({ ...stored, frameStyle: { template: "m15", border: "silver" } }, { border: "black" })).toMatchObject({ ok: true, frameStyle: { template: "m15" } });
    const values = (border?: string) => ({ frame_style: { template: "m15", ...(border ? { border } : {}) }, color_identity: ["red"] }) as never;
    const black = { frame_style: { template: "m15" }, color_identity: ["red"] as ColorIdentity[] };
    expect(frameAnatomyPatchFor(black, values("silver"))).toEqual({ border: "silver" });
  });

  it("the schemas take the four words", () => {
    for (const ok of ["black", "white", "gold", "silver"]) {
      expect(frameStyleSchema.safeParse({ template: "m15", border: ok }).success, ok).toBe(true);
      expect(frameAnatomyPatchSchema.safeParse({ border: ok }).success, ok).toBe(true);
    }
    for (const bad of ["yellow", "Silver", true]) expect(frameStyleSchema.safeParse({ template: "m15", border: bad }).success, String(bad)).toBe(false);
  });

  it("an import follows its printing", () => {
    const silver = importedAnatomy({ printed_border: "silver", color_identity: ["red"] }, "m15");
    expect(silver.style.border).toBe("silver");
    expect(importedFormAnatomy(silver.style).border).toBe("silver");
    expect(newCardFrameStyle({ template: "m15borderless", ...importedAnatomy({ printed_border: "silver" }, "m15borderless").style }, "creature").border).toBeUndefined();
  });
});
