import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  NEW_CARD_ANATOMY,
  anatomyDefaults,
  anatomyOn,
  applyFrameAnatomyPatch,
  frameAnatomyOf,
  frameBorderColorsOf,
  importedAnatomy,
  importedFormAnatomy,
  newCardFrameStyle,
  normalizeAnatomy,
  storedAnatomyOf,
} from "@/lib/cards/anatomy";
import {
  CARD_BORDER_COLORS,
  CARD_BORDER_RECT,
  cardBorderBackdropClass,
  cardBorderDataUrl,
  cardBorderRgb,
  isCardBorderColor,
  profileBorderColors,
  profileDrawsBorder,
  resolveCardBorder,
} from "@/lib/cards/card-border";
import { GOLD_BORDER_HEX, GOLD_BORDER_RGB, goldBorderDataUrl, goldBorderSvg, resolveGoldBorder, wantsGoldBorder } from "@/lib/cards/gold-border";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { WHITE_BORDER_HEX, WHITE_BORDER_RECT, whiteBorderDataUrl } from "@/lib/cards/white-border";
import { frameAnatomyPatchFor } from "@/lib/creator/revise";
import { frameAnatomyPatchSchema, frameStyleSchema } from "@/lib/validation/card";
import { CARD_BORDER_VALUES, FRAME_TEMPLATE_VALUES, type ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.69 — the gold border, the pure rules. An ADDITION, opt-in per card:
// `frame_style.border` is "white", "gold" or absent. What holds:
//   • gold is declared on exactly the four PROFILES entries that declare the
//     white border (the 1997 and 2003 frames and their lands) — never the
//     1993 pair (4.30b's ask-first) nor the reprint look (no reprint prints
//     a coloured border);
//   • the drawing is ONE flat ring — the gold to the card's edge over the
//     master's black border and its anti-aliased edge pixel — no keyline
//     (the World Championship decks print none), one gold on screen and in
//     print;
//   • a NEW card starts black, the save keeps "gold" only where the frame
//     draws it, an edit flips it through frame_anatomy, an import follows
//     its printing;
//   • every white-border answer is the white border's own, byte for byte.
// Real bakes: tests/unit/render/gold-border-bake.test.tsx; the preview and
// the creator's row: tests/unit/components/gold-border-preview.test.tsx;
// imports: tests/unit/scryfall/gold-border-import.test.ts.
// ---------------------------------------------------------------------------

const SCOPE = ["retro", "retroland", "modern", "modernland"];
const RETRO_GOLD = { insetPx: { top: 82, right: 74, bottom: 81, left: 74 } };
const MODERN_GOLD = { insetPx: { top: 72, right: 72, bottom: 72, left: 72 } };

describe("where the gold border is declared", () => {
  it("on exactly the four PROFILES entries that draw the white border on the 1997 and 2003 frames", () => {
    const gold = FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).goldBorder);
    expect(gold).toEqual(FRAME_TEMPLATE_VALUES.filter((t) => SCOPE.includes(t)));
    // (The 1993 pair draws the white border too since TODO 4.30b — Unlimited's
    // — but no gold: the Pro Tour Collector Set's is 4.69's, not built.)
    expect(gold).toEqual(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).whiteBorder && !["agclassic", "alphaland"].includes(t)));
    for (const t of ["agclassic", "alphaland", "retroreprint", "retrolandreprint", "m15", "m15land", "split"]) {
      expect(getFrameProfile(t).goldBorder, t).toBeUndefined();
      expect(frameBorderColorsOf(t), t).not.toContain("gold");
    }
    for (const t of SCOPE) {
      // (…and silver since TODO 4.78: silver-border.test.ts.)
      expect(frameBorderColorsOf(t).slice(0, 2), t).toEqual(["white", "gold"]);
      expect(frameAnatomyOf(t).border, t).toBe(true);
    }
  });

  it("over each master's black border and its anti-aliased edge pixel — no keyline", () => {
    for (const t of ["retro", "retroland"]) expect(getFrameProfile(t).goldBorder, t).toEqual(RETRO_GOLD);
    for (const t of ["modern", "modernland"]) expect(getFrameProfile(t).goldBorder, t).toEqual(MODERN_GOLD);
    // The gold reaches no further in than the white border's keyline does:
    // every text slot that keeps clear of the white's keyline keeps clear
    // of the gold (white-border.test.ts holds the © slot and the slots).
    for (const t of SCOPE) {
      const { goldBorder, whiteBorder } = getFrameProfile(t);
      for (const edge of ["top", "right", "bottom", "left"] as const) {
        expect(goldBorder!.insetPx[edge], `${t} ${edge}`).toBeGreaterThanOrEqual(whiteBorder!.insetPx[edge]);
        expect(goldBorder!.insetPx[edge], `${t} ${edge}`).toBeLessThanOrEqual(whiteBorder!.insetPx[edge] + whiteBorder!.keylinePx);
      }
    }
  });

  // With the bucket's masters present (FRAMES_BUILD_DIR / .frames-cache):
  // EVERY master of the four templates (every colour key and pair master),
  // twenty points along each edge (12 % → 88 %). At each:
  //   • no border black is left uncovered — the run of pure black (every
  //     channel ≤ 3) from the card's edge ends inside the gold; the one
  //     exception allowed is a dark pixel of the frame's own artwork right at
  //     the gold's edge (≤ 2 px, at most one point an edge: modernland/g's
  //     bottom-left texture);
  //   • the gold covers border black only — the pixel three in from its inner
  //     edge is the border's (every channel ≤ 12) — but on the MSE gold master
  //     `retro/m`, whose box is smaller than the era's: the gold (as the white
  //     border, 4.30) takes its outer rows there.
  const cache = [process.env.FRAMES_BUILD_DIR, ".frames-cache", ".frames-build"].find(
    (dir) => dir && fs.existsSync(path.join(dir, "retro", "w.png")),
  );
  it.runIf(Boolean(cache))("leaves no black of the master's border uncovered on any of its masters", async () => {
    let masters = 0;
    for (const t of SCOPE) {
      const { top, right, bottom, left } = getFrameProfile(t).goldBorder!.insetPx;
      const files = fs.readdirSync(path.join(cache!, t)).filter((f) => /^[a-z]+\.png$/.test(f));
      for (const file of files) {
        masters += 1;
        const { data, info } = await sharp(path.join(cache!, t, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const W = info.width;
        const H = info.height;
        const peak = (x: number, y: number) => {
          const i = (y * W + x) * 4;
          return Math.max(data[i], data[i + 1], data[i + 2]);
        };
        const edges = [
          ["top", top, (s: number, d: number) => [Math.round(W * s), d]],
          ["right", right, (s: number, d: number) => [W - 1 - d, Math.round(H * s)]],
          ["bottom", bottom, (s: number, d: number) => [Math.round(W * s), H - 1 - d]],
          ["left", left, (s: number, d: number) => [d, Math.round(H * s)]],
        ] as const;
        for (const [edge, inset, at] of edges) {
          let past = 0;
          for (let k = 0; k <= 19; k += 1) {
            const s = 0.12 + k * 0.04;
            let d = 0;
            while (d < 140 && peak(...(at(s, d) as [number, number])) <= 3) d += 1;
            if (d > inset) {
              past += 1;
              expect(d - inset, `${t}/${file} ${edge} at ${s.toFixed(2)}: black runs ${d} px`).toBeLessThanOrEqual(2);
            }
            if (file !== "m.png" || t !== "retro") {
              expect(peak(...(at(s, inset - 3) as [number, number])), `${t}/${file} ${edge} at ${s.toFixed(2)}: under the gold`).toBeLessThanOrEqual(12);
            }
          }
          expect(past, `${t}/${file} ${edge}`).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(masters).toBeGreaterThanOrEqual(58);
  }, 300_000);
});

describe("the drawing", () => {
  it("is ONE even-odd ring on the HD canvas, the gold to the edge, nothing else", () => {
    expect(goldBorderSvg(RETRO_GOLD)).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2100" width="1500" height="2100" preserveAspectRatio="none">` +
        `<path fill="#a7884b" fill-rule="evenodd" d="M0 0H1500V2100H0ZM74 82H1426V2019H74Z"/>` +
        `</svg>`,
    );
    expect(goldBorderSvg(MODERN_GOLD, true)).toContain('viewBox="0 0 2100 1500"');
    expect(goldBorderSvg(MODERN_GOLD)).not.toContain("#000000");
    expect(GOLD_BORDER_HEX).toBe("#a7884b");
    expect([...GOLD_BORDER_RGB]).toEqual([0xa7, 0x88, 0x4b]);
  });

  it("is one data: URL per slot — the same bytes for both renderers, both finish masks and print", () => {
    const slot = getFrameProfile("modern").goldBorder!;
    const url = goldBorderDataUrl(slot);
    expect(decodeURIComponent(url.slice("data:image/svg+xml;utf8,".length))).toBe(goldBorderSvg(slot));
    expect(goldBorderDataUrl({ insetPx: { ...slot.insetPx } })).toBe(url);
    const border = resolveCardBorder(getFrameProfile("modern"), { border: "gold" })!;
    expect(border).toEqual({ color: "gold", slot });
    // One gold: the print medium draws the same bytes and fills the same
    // corners (the white's #ffffff print white is the white's alone).
    expect(cardBorderDataUrl(border)).toBe(url);
    expect(cardBorderDataUrl(border, false, "print")).toBe(url);
    expect([...cardBorderRgb(border)]).toEqual([0xa7, 0x88, 0x4b]);
    expect([...cardBorderRgb(border, "print")]).toEqual([0xa7, 0x88, 0x4b]);
    expect(cardBorderBackdropClass(border)).toBe(`bg-[${GOLD_BORDER_HEX}]`);
    expect(CARD_BORDER_RECT).toBe(WHITE_BORDER_RECT);
  });

  it("the white border through the same door is the white border's own, byte for byte", () => {
    for (const t of SCOPE) {
      const profile = getFrameProfile(t);
      const white = resolveCardBorder(profile, { border: "white" })!;
      expect(white).toEqual({ color: "white", slot: profile.whiteBorder });
      expect(cardBorderDataUrl(white)).toBe(whiteBorderDataUrl(profile.whiteBorder!));
      expect(cardBorderDataUrl(white, false, "print")).toBe(whiteBorderDataUrl(profile.whiteBorder!, false, "print"));
      expect([...cardBorderRgb(white, "print")]).toEqual([255, 255, 255]);
      expect(cardBorderBackdropClass(white)).toBe(`bg-[${WHITE_BORDER_HEX}]`);
    }
  });

  it("is drawn for exactly \"gold\" on a profile that declares it", () => {
    const modern = getFrameProfile("modern");
    expect(resolveGoldBorder(modern, { border: "gold" })).toBe(modern.goldBorder);
    for (const style of [undefined, null, {}, { border: "black" }, { border: "Gold" }, { border: "yellow" }, { border: true }]) {
      expect(resolveGoldBorder(modern, style as never), JSON.stringify(style)).toBeNull();
      expect(resolveCardBorder(modern, style as never), JSON.stringify(style)).toBeNull();
      expect(wantsGoldBorder(style as never)).toBe(false);
    }
    for (const t of ["m15", "agclassic", "retroreprint", "split", "m15borderless"]) {
      expect(resolveCardBorder(getFrameProfile(t), { border: "gold" }), t).toBeNull();
    }
  });

  it("names its colours in ONE list", () => {
    expect(CARD_BORDER_COLORS.slice(0, 2)).toEqual(["white", "gold"]);
    expect(CARD_BORDER_VALUES.slice(0, 3)).toEqual(["black", "white", "gold"]);
    expect(["white", "gold", "black", "yellow", null].map(isCardBorderColor)).toEqual([true, true, false, false, false]);
    expect(profileBorderColors(getFrameProfile("retro")).slice(0, 2)).toEqual(["white", "gold"]);
    expect(profileBorderColors({ goldBorder: RETRO_GOLD })).toEqual(["gold"]);
    expect(profileDrawsBorder({ whiteBorder: getFrameProfile("retro").whiteBorder }, "gold")).toBe(false);
  });
});

describe("the choice", () => {
  it("a new card starts BLACK: no default stamps the key", () => {
    expect("border" in NEW_CARD_ANATOMY).toBe(false);
    for (const t of FRAME_TEMPLATE_VALUES) expect("border" in anatomyDefaults(t), t).toBe(false);
    for (const t of SCOPE) {
      expect("border" in newCardFrameStyle({ template: t as never }, "creature"), t).toBe(false);
      expect(newCardFrameStyle({ template: t as never, border: "gold" }, "creature").border, t).toBe("gold");
    }
    expect(anatomyOn({ border: "gold" }, "border")).toBe(true);
  });

  it("is stored as \"gold\" only where the frame draws it", () => {
    for (const t of SCOPE) expect(normalizeAnatomy({ border: "gold" }, t, "creature"), t).toEqual({ border: "gold" });
    for (const t of FRAME_TEMPLATE_VALUES.filter((v) => !SCOPE.includes(v))) {
      expect(normalizeAnatomy({ border: "gold" }, t, "creature"), t).toEqual({});
    }
    expect(storedAnatomyOf({ border: "gold" })).toEqual({ border: "gold" });
    expect(storedAnatomyOf({ border: "Gold" })).toEqual({});
  });

  it("an edit flips it through frame_anatomy alone: \"gold\" sets the key, \"black\" removes it, \"white\" swaps it", () => {
    const stored = { frameStyle: { template: "retro", finish: "regular" }, colorIdentity: ["red"] as const, cardType: "creature" };
    expect(applyFrameAnatomyPatch(stored, { border: "gold" })).toEqual({ ok: true, frameStyle: { template: "retro", finish: "regular", border: "gold" }, colorIdentity: null });
    const gold = { ...stored, frameStyle: { ...stored.frameStyle, border: "gold" } };
    expect(applyFrameAnatomyPatch(gold, { border: "black" })).toEqual({ ok: true, frameStyle: stored.frameStyle, colorIdentity: null });
    expect(applyFrameAnatomyPatch(gold, { border: "white" })).toMatchObject({ ok: true, frameStyle: { border: "white" } });
    expect(applyFrameAnatomyPatch({ ...stored, frameStyle: { template: "m15" } }, { border: "gold" })).toMatchObject({ ok: true, frameStyle: { template: "m15" } });
    // The editor sends the key only when the form and the stored card differ.
    const values = (border?: string) => ({ frame_style: { template: "retro", ...(border ? { border } : {}) }, color_identity: ["red"] }) as never;
    const black = { frame_style: { template: "retro" }, color_identity: ["red"] as ColorIdentity[] };
    const goldCard = { frame_style: { template: "retro", border: "gold" }, color_identity: ["red"] as ColorIdentity[] };
    expect(frameAnatomyPatchFor(black, values("gold"))).toEqual({ border: "gold" });
    expect(frameAnatomyPatchFor(goldCard, values("gold"))).toBeUndefined();
    expect(frameAnatomyPatchFor(goldCard, values("black"))).toEqual({ border: "black" });
    expect(frameAnatomyPatchFor(goldCard, values("white"))).toEqual({ border: "white" });
    expect(frameAnatomyPatchFor(goldCard, values())).toEqual({ border: "black" });
  });

  it("the schemas take the three words and nothing else", () => {
    for (const ok of ["black", "white", "gold"]) {
      expect(frameStyleSchema.safeParse({ template: "retro", border: ok }).success, ok).toBe(true);
      expect(frameAnatomyPatchSchema.safeParse({ border: ok }).success, ok).toBe(true);
    }
    for (const bad of ["yellow", "Gold", true, null, "#a7884b"]) {
      expect(frameStyleSchema.safeParse({ template: "retro", border: bad }).success, String(bad)).toBe(false);
      expect(frameAnatomyPatchSchema.safeParse({ border: bad }).success, String(bad)).toBe(false);
    }
  });

  it("an import follows its printing: gold for a gold-bordered one", () => {
    const gold = importedAnatomy({ printed_border: "gold", color_identity: ["red"] }, "retro");
    expect(gold.style.border).toBe("gold");
    expect(importedFormAnatomy(gold.style).border).toBe("gold");
    // Landed on a frame without the piece (the 1993 frame), the save drops it.
    expect(newCardFrameStyle({ template: "agclassic", ...importedAnatomy({ printed_border: "gold" }, "agclassic").style }, "creature").border).toBeUndefined();
  });
});
