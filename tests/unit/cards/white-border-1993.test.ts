import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { frameBorderColorsOf, normalizeAnatomy } from "@/lib/cards/anatomy";
import { cardBorderFrameDyPx, cardBorderRectIn, CARD_BORDER_RECT, resolveCardBorder } from "@/lib/cards/card-border";
import { BRAND_MARK_LIGHT_INK, copyrightSlotLayout } from "@/lib/cards/copyright-slot";
import { getFrameProfile, type FrameProfile } from "@/lib/cards/template-layout";
import { WHITE_BORDER_1993_LINE_HEX, importedWhiteDrawn, whiteBorderFrameDyPx, whiteBorderSvg } from "@/lib/cards/white-border";
import { BUILD, PROOF_2026_12_09 } from "@/scripts/lib/white-border-1993.mjs";

// ---------------------------------------------------------------------------
// TODO 4.30b — the white border on the 1993 frame, the rules (owner
// 2026-12-09: UNLIMITED's — the Alpha drawing with a white border; never
// Revised, Fourth Edition or Chronicles). What holds:
//   • `agclassic` and `alphaland` declare it on their PROFILES entries, with
//     the proof's numbers (scripts/lib/white-border-1993.mjs): the white to
//     7 px short of the frame, the line those 7 px in Unlimited's grey,
//     OUTSIDE the frame, and the frame moved 6 px down (`frameDyPx`) — the
//     only slot that moves anything;
//   • the masters in git have the black border the numbers assume;
//   • the © slot sits ON the border here (the 1993 card has one line in its
//     strip), so — unlike the 1997 / 2003 frames, whose slot is inside the
//     frame (white-border.test.ts) — it declares the ONE flat dark ink it
//     takes on the white, and its mark and a clean download's footer text
//     land inside the white band, clear of the line;
//   • every text slot, moved with the frame, stays inside the frame's box.
// Real bakes: tests/unit/render/white-border-1993-bake.test.tsx; imports:
// tests/unit/scryfall/white-border-1993-import.test.ts.
// ---------------------------------------------------------------------------

const ALPHA = ["agclassic", "alphaland"] as const;
const H = 2100;
const W = 1500;

describe("the slot", () => {
  it("is the proof's: the white to the line, the line outside the frame, the frame 6 px down", () => {
    for (const t of ALPHA) {
      const slot = getFrameProfile(t).whiteBorder!;
      expect(slot, t).toEqual({ insetPx: BUILD.insetPx, keylinePx: BUILD.keylinePx, keylineHex: BUILD.lineHex, frameDyPx: BUILD.frameDyPx, importedOnlyFrom: "unlimited" });
      // An import draws it only from an Unlimited printing (the #894 check:
      // every other white printing keeps its white elsewhere, black here).
      expect(importedWhiteDrawn(slot, { printed_border_unlimited: true })).toBe(true);
      expect(importedWhiteDrawn(slot, {})).toBe(false);
      expect(slot.keylineHex).toBe(WHITE_BORDER_1993_LINE_HEX);
      expect(whiteBorderFrameDyPx(slot)).toBe(6);
    }
    const { masterBlackBorderPx: black, whiteEndPx, frameShiftPx, lineCore } = PROOF_2026_12_09;
    // The line is exactly the moved masters' black border past the white:
    // the frame moves DOWN, so 6 px more of it above and 6 px less below.
    expect(BUILD.insetPx.top + BUILD.keylinePx).toBe(black.top + BUILD.frameDyPx);
    expect(BUILD.insetPx.bottom + BUILD.keylinePx).toBe(black.bottom - BUILD.frameDyPx);
    expect(BUILD.insetPx.left + BUILD.keylinePx).toBe(black.left);
    expect(BUILD.insetPx.right + BUILD.keylinePx).toBe(black.right);
    // …and the white ends within a pixel of the prints on every edge.
    for (const edge of ["top", "right", "bottom", "left"] as const) expect(Math.abs(BUILD.insetPx[edge] - whiteEndPx[edge]), edge).toBeLessThanOrEqual(1);
    // The move: even (whole px at 750), within a pixel of the frame's edges.
    expect(BUILD.frameDyPx % 2).toBe(0);
    expect(Math.abs(BUILD.frameDyPx - frameShiftPx.byTopEdge)).toBeLessThanOrEqual(1);
    expect(Math.abs(BUILD.frameDyPx - frameShiftPx.byBottomEdge)).toBeLessThanOrEqual(1);
    // The grey is the line's measured core.
    expect(BUILD.lineHex).toBe(`#${lineCore.rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
  });

  it("the masters in git have the black border the numbers assume (all fifteen)", async () => {
    const { masterBlackBorderPx } = PROOF_2026_12_09;
    for (const t of ALPHA) {
      const dir = path.join(process.cwd(), "public/frames", t);
      const keys = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).map((f) => f.slice(0, -4));
      expect(keys.length, t).toBeGreaterThanOrEqual(7);
      for (const key of keys) {
        const { data, info } = await sharp(path.join(dir, `${key}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        expect([info.width, info.height]).toEqual([W, H]);
        const black = (x: number, y: number) => {
          const i = (y * W + x) * 4;
          return data[i + 3] === 255 && Math.max(data[i], data[i + 1], data[i + 2]) <= 8;
        };
        const depth = (edge: "top" | "right" | "bottom" | "left") => {
          const along = edge === "left" || edge === "right" ? [120, H - 120] : [120, W - 120];
          for (let d = 0; d < 140; d += 1) {
            for (let t2 = along[0]; t2 < along[1]; t2 += 1) {
              const [x, y] = edge === "left" ? [d, t2] : edge === "right" ? [W - 1 - d, t2] : edge === "top" ? [t2, d] : [t2, H - 1 - d];
              if (!black(x, y)) return d;
            }
          }
          return 140;
        };
        expect({ top: depth("top"), right: depth("right"), bottom: depth("bottom"), left: depth("left") }, `${t}/${key}`).toEqual(masterBlackBorderPx);
      }
    }
  }, 60_000);

  it("draws the same two rings as the 1997 / 2003 frames, the line in its grey", () => {
    const svg = whiteBorderSvg(getFrameProfile("agclassic").whiteBorder!);
    expect(svg).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2100" width="1500" height="2100" preserveAspectRatio="none">` +
        `<path fill="#ececea" fill-rule="evenodd" d="M0 0H1500V2100H0ZM71 86H1430V2015H71Z"/>` +
        `<path fill="#272320" fill-rule="evenodd" d="M71 86H1430V2015H71ZM78 93H1423V2008H78Z"/>` +
        `</svg>`,
    );
    // A print file: pure white, the same grey line (ink).
    expect(whiteBorderSvg(getFrameProfile("agclassic").whiteBorder!, false, "print")).toBe(svg.replace('fill="#ececea"', 'fill="#ffffff"'));
  });

  it("only the 1993 frame's white border moves the frame; every other border and frame, nothing", () => {
    expect(cardBorderFrameDyPx(resolveCardBorder(getFrameProfile("agclassic"), { border: "white" }))).toBe(6);
    expect(cardBorderFrameDyPx(resolveCardBorder(getFrameProfile("alphaland"), { border: "white" }))).toBe(6);
    for (const [t, border] of [["agclassic", undefined], ["agclassic", "black"], ["agclassic", "gold"], ["retro", "white"], ["retro", "gold"], ["modern", "silver"], ["m15", "silver"], ["m15", "white"]] as const) {
      expect(cardBorderFrameDyPx(resolveCardBorder(getFrameProfile(t), { border })), `${t} ${border}`).toBe(0);
    }
    expect(cardBorderFrameDyPx(null)).toBe(0);
    // …and every other frame draws any imported white (no importedOnlyFrom).
    for (const t of ["retro", "retroland", "modern", "modernland"]) {
      expect(getFrameProfile(t).whiteBorder!.importedOnlyFrom, t).toBeUndefined();
      expect(importedWhiteDrawn(getFrameProfile(t).whiteBorder, {}), t).toBe(true);
    }
    expect(importedWhiteDrawn(undefined, {})).toBe(true);
    // The border's own rect, inside a moved face, is the card's: drawn back up.
    expect(cardBorderRectIn(0)).toBe(CARD_BORDER_RECT);
    expect(cardBorderRectIn((6 / 2100) * 100)).toEqual({ topPct: -(6 / 2100) * 100, leftPct: 0, widthPct: 100, heightPct: 100 });
  });
});

describe("the switch on the pair", () => {
  it("Black | White in the creator, stored as \"white\" only — never gold or silver", () => {
    for (const t of ALPHA) {
      expect(frameBorderColorsOf(t), t).toEqual(["white"]);
      const kind = t === "alphaland" ? "land" : "creature";
      expect(normalizeAnatomy({ border: "white" }, t, kind)).toEqual({ border: "white" });
      for (const other of ["black", "gold", "silver", "yellow"]) expect(normalizeAnatomy({ border: other } as never, t, kind), `${t} ${other}`).toEqual({});
    }
  });
});

/** The pixel box (HD px) of a laid-out © slot ON the card: its layout's
 *  positions moved with the frame. */
function slotBoxOnCard(profile: FrameProfile, layout: NonNullable<ReturnType<typeof copyrightSlotLayout>>, dyPx: number) {
  if (layout.kind === "brand") {
    const a = layout.anchor;
    const bottom = ((a.baselinePct / 100) * H) + dyPx + 0.25 * a.sizePct * W;
    return { left: ((a.rightPct - a.widthPct) / 100) * W, right: (a.rightPct / 100) * W, top: (a.topPct / 100) * H + dyPx, bottom };
  }
  if (layout.kind === "text") {
    const top = (layout.topPct / 100) * H + dyPx;
    return { left: (layout.xPct / 100) * W, right: ((layout.xPct + layout.widthPct) / 100) * W, top, bottom: top + layout.lineHeight * layout.sizePct * W };
  }
  return null;
}

describe("the © slot on the border (the mark, a clean download's footer text)", () => {
  it("declares its ONE flat dark ink on the white, and the light mark and the silver text on the black stay as they were", () => {
    for (const t of ALPHA) {
      const profile = getFrameProfile(t);
      const slot = profile.copyrightSlot!;
      expect(slot.endPct, t).toBeDefined();
      expect(slot.whiteBorderInkHex, t).toBe("#17120c");
      const white = resolveCardBorder(profile, { border: "white" });
      for (const key of ["w", "u", "b", "r", "g", "c", "m", "a"]) {
        // Black border: main's layout, call for call (the light mark).
        const black = copyrightSlotLayout(profile, key, { kind: "display" });
        expect(black).toEqual(copyrightSlotLayout(profile, key, { kind: "display" }, null));
        expect(black).toMatchObject({ kind: "brand", ink: { kind: "light" } });
        // White border: the same box, the flat dark ink.
        const onWhite = copyrightSlotLayout(profile, key, { kind: "display" }, white);
        expect(onWhite).toEqual({ ...black, ink: { kind: "flat", colorHex: "#17120c" } });
        const text = copyrightSlotLayout(profile, key, { kind: "download", footerText: "Proxy — not for sale" }, white);
        expect(text).toMatchObject({ kind: "text", colorHex: "#17120c" });
        expect({ ...text, colorHex: null }).toEqual({ ...copyrightSlotLayout(profile, key, { kind: "download", footerText: "Proxy — not for sale" }), colorHex: null });
      }
    }
    // A slot inside the frame (the 1997 / 2003 frames) never reads it.
    expect(getFrameProfile("retro").copyrightSlot!.whiteBorderInkHex).toBeUndefined();
    const retro = getFrameProfile("retro");
    expect(copyrightSlotLayout(retro, "r", { kind: "display" }, resolveCardBorder(retro, { border: "white" }))).toEqual(copyrightSlotLayout(retro, "r", { kind: "display" }));
    // The mark's light ink is the shared module's (render-parity holds the renderers to it).
    expect(BRAND_MARK_LIGHT_INK).toBe("rgba(255,255,255,0.82)");
  });

  it("lands inside the white band under the frame, clear of the line and the card's edge — moved with the frame", () => {
    for (const t of ALPHA) {
      const profile = getFrameProfile(t);
      const { insetPx, frameDyPx = 0 } = profile.whiteBorder!;
      const white = resolveCardBorder(profile, { border: "white" });
      const band = { top: H - insetPx.bottom, bottom: H, left: 0, right: W };
      for (const surface of [{ kind: "display" } as const, { kind: "download", footerText: "Proxy — not for sale, printed at home" } as const]) {
        const laid = copyrightSlotLayout(profile, "w", surface, white)!;
        const box = slotBoxOnCard(profile, laid, frameDyPx)!;
        expect(box.top, `${t} ${surface.kind} top`).toBeGreaterThan(band.top + 8);
        expect(box.bottom, `${t} ${surface.kind} bottom`).toBeLessThan(band.bottom - 8);
        expect(box.right, `${t} ${surface.kind} right`).toBeLessThan(W - 16);
        expect(box.left, `${t} ${surface.kind} left`).toBeGreaterThan(16);
      }
    }
  });

  it("every text slot, moved with the frame, stays inside the frame's box (no ink on the line or the white)", () => {
    for (const t of ALPHA) {
      const profile = getFrameProfile(t);
      const { insetPx, keylinePx, frameDyPx = 0 } = profile.whiteBorder!;
      const box = { top: insetPx.top + keylinePx, bottom: H - insetPx.bottom - keylinePx, left: insetPx.left + keylinePx, right: W - insetPx.right - keylinePx };
      for (const slot of [profile.title, profile.type, profile.rules, profile.footer!, profile.pt!]) {
        const r = slot.rect;
        expect((r.topPct / 100) * H + frameDyPx, t).toBeGreaterThan(box.top);
        expect(((r.topPct + r.heightPct) / 100) * H + frameDyPx, t).toBeLessThan(box.bottom);
        expect((r.leftPct / 100) * W, t).toBeGreaterThan(box.left);
        expect(((r.leftPct + r.widthPct) / 100) * W, t).toBeLessThan(box.right);
      }
      const art = profile.artSlot;
      expect((art.topPct / 100) * H + frameDyPx).toBeGreaterThan(box.top);
      expect(((art.topPct + art.heightPct) / 100) * H + frameDyPx).toBeLessThan(box.bottom);
    }
  });
});
