// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CardPreview } from "@/components/cards/card-preview";
import { BRAND_MARK_GEOMETRY, brandMarkWidthPct } from "@/lib/cards/collector-layout";
import { copyrightSlotBox, copyrightSlotLayout } from "@/lib/cards/copyright-slot";
import { rulesTextWidthEm } from "@/lib/cards/rules-metrics";
import {
  LANDSCAPE_COPYRIGHT,
  LANDSCAPE_COPYRIGHT_TEXT_MAX_PX,
  LANDSCAPE_CREDIT_AIR_PX,
  M15_COLLECTOR,
  getFrameProfile,
  turnedCopyrightStartPx,
} from "@/lib/cards/template-layout";
import { TYPE_FACES } from "@/lib/cards/type-faces";
import { displayPct } from "@/lib/cards/typography";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// Layout v77 (owner 2026-11-30): on split and battle the pipglyph.com mark
// sits where print sets the legal line — down the LEFT border, turned with
// the card like the artist credit beside it, in the column of the collector
// line's first line (the "™ & © … Wizards of the Coast" line of MH2 #123,
// MH2 #60, TSR #161, GRN #221, MKM #246 and MOM #1 / #22 / #63 / #149: its
// baseline 102.5 px from the left edge, its end 1395–1401 px down) — and a
// paid clean download's footer text with it. One slot both renderers read
// (FrameProfile.copyrightSlot = LANDSCAPE_COPYRIGHT, CopyrightSlot.turn),
// laid out in the card's UNTURNED box (copyrightSlotBox) and turned in place.
// The bakes: tests/unit/render/landscape-v43-bake.test.tsx.
// ---------------------------------------------------------------------------

afterEach(cleanup);

const W = 2100;
const H = 1500;
// (…and the Room, TODO 4.27: the landscape pair's turned slot and credit —
// its borderless dress too, Room PR 2b: the same black left border.)
const LANDSCAPE = ["split", "fuse", "battle", "room", "m15borderlessroom"] as const;
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];

/** A turned slot's frame point (x % of the unturned box's width, y % of its
 *  height) on the landscape card, in HD px — the box turned clockwise. */
function onCard(xPct: number, yPct: number): { x: number; y: number } {
  // The unturned box is the portrait card: H px wide, W px tall.
  const px = (xPct / 100) * H;
  const py = (yPct / 100) * W;
  return { x: W - py, y: px };
}

describe("LANDSCAPE_COPYRIGHT — the slot's numbers", () => {
  it("is split's and battle's © slot, turned a quarter turn", () => {
    for (const t of LANDSCAPE) {
      const p = getFrameProfile(t);
      expect(p.copyrightSlot, t).toBe(LANDSCAPE_COPYRIGHT);
      expect(p.orientation, t).toBe("landscape");
      // The slot replaces the bottom-border placement: no brandMark is read.
      expect(p.brandMark, t).toBeUndefined();
      // Its artist credit stays the turned M15 footer beside it.
      expect(p.footerTurn, t).toBe(90);
    }
    expect(LANDSCAPE_COPYRIGHT.turn).toBe(90);
  });

  it("ends where M15's © slot ends and sets a clean download's text as the collector line's © slot does — the numbers restated, held together here — never longer than the prints' © line", () => {
    expect(LANDSCAPE_COPYRIGHT.endPct).toBe(M15_COLLECTOR.rightPct);
    expect(LANDSCAPE_COPYRIGHT.sizePct).toBeCloseTo(displayPct(M15_COLLECTOR.markTextSizePct, "landscape"), 12);
    // The prints' "™ & © … Wizards of the Coast" runs 898–1401 px: 500 px.
    expect(LANDSCAPE_COPYRIGHT_TEXT_MAX_PX).toBe(500);
    expect(LANDSCAPE_COPYRIGHT.maxWidthPct * W).toBeCloseTo(LANDSCAPE_COPYRIGHT_TEXT_MAX_PX, 9);
    expect(LANDSCAPE_COPYRIGHT.font).toBe("body");
    // The mark at its normal size: the border mark's em, short-side scaled.
    expect(LANDSCAPE_COPYRIGHT.markSizePct! * W).toBeCloseTo(BRAND_MARK_GEOMETRY.fontPct * H, 9);
  });

  it("puts the line's baseline 102.5 px from the left edge and its end 1403 px down — the prints' © line (102.5 / 1395–1401)", () => {
    const end = onCard(LANDSCAPE_COPYRIGHT.endPct!, LANDSCAPE_COPYRIGHT.baselinePct);
    expect(end.x).toBeCloseTo(102.5, 9);
    expect(end.y).toBeCloseTo(1403.1, 9);
  });

  it("ends the turned artist credit 24 px before the slot can start, so a long credit is cut there — its start and column as before", () => {
    // The slot at its longest starts 903.1 px down; the mark is shorter.
    expect(turnedCopyrightStartPx(LANDSCAPE_COPYRIGHT)).toBeCloseTo(903.1, 6);
    expect((brandMarkWidthPct(5 / 7) / 100) * W).toBeLessThan(LANDSCAPE_COPYRIGHT_TEXT_MAX_PX);
    expect(LANDSCAPE_CREDIT_AIR_PX).toBe(24);
    for (const t of LANDSCAPE) {
      const band = getFrameProfile(t).footer!.rect;
      // From 97.5 px down (4.21b's start, M15's slot turned) …
      expect((band.topPct / 100) * H).toBeCloseTo(97.5, 9);
      // … to 879.1 px: the slot's farthest start less the air.
      expect(((band.topPct + band.heightPct) / 100) * H).toBeCloseTo(903.1 - 24, 6);
      // The column is the credit's own (x 46–113 px), left of the slot's.
      expect((band.leftPct / 100) * W).toBeCloseTo(46.2, 6);
      expect(((band.leftPct + band.widthPct) / 100) * W).toBeCloseTo(113.4, 6);
    }
  });
});

describe("copyrightSlotLayout — the turned slot", () => {
  it("display: the mark at its normal size, ending on the slot, in its standard white on every key of both frames", () => {
    const borderMarkPx = (brandMarkWidthPct(5 / 7) / 100) * W;
    for (const t of LANDSCAPE) {
      for (const key of KEYS) {
        const layout = copyrightSlotLayout(getFrameProfile(t), key, { kind: "display" });
        if (layout?.kind !== "brand") throw new Error(`${t}/${key}: no mark`);
        expect(layout.turn, `${t}/${key}`).toBe(90);
        expect(layout.ink).toEqual({ kind: "light" });
        const a = layout.anchor;
        // Its em: 39 px, as the border mark's on a landscape card.
        expect(a.sizePct * W).toBeCloseTo(39, 9);
        // Its length in the unturned box: the border mark's px, unchanged.
        expect((a.widthPct / 100) * H).toBeCloseTo(borderMarkPx, 9);
        expect(a.rightPct).toBe(M15_COLLECTOR.rightPct);
        expect(a.baselinePct).toBe(LANDSCAPE_COPYRIGHT.baselinePct);
        // Its line box's top one ascent of the brand face above the baseline
        // (% of the box's height, the card's width).
        expect(((a.baselinePct - a.topPct) / 100) * W).toBeCloseTo(TYPE_FACES.display.ascentEm * 39, 6);
      }
    }
  });

  it("a clean download: the footer text in MPlantin at 34 px, in the footer's ink, ending on the slot; a long one cut at 500 px with ONE …", () => {
    for (const t of LANDSCAPE) {
      const profile = getFrameProfile(t);
      const layout = copyrightSlotLayout(profile, "r", { kind: "download", footerText: "  Proxy — not for sale  " });
      if (layout?.kind !== "text") throw new Error("unreachable");
      expect(layout).toMatchObject({ kind: "text", text: "Proxy — not for sale", turn: 90, colorHex: profile.footer!.colorHex });
      expect(layout.face).toBe(TYPE_FACES.body);
      expect(layout.sizePct * W).toBeCloseTo(34, 9);
      expect((layout.widthPct / 100) * H).toBeCloseTo(rulesTextWidthEm("Proxy — not for sale") * 34, 6);
      expect(layout.xPct + layout.widthPct).toBeCloseTo(M15_COLLECTOR.rightPct, 9);
      const long = copyrightSlotLayout(profile, "r", { kind: "download", footerText: "Printed for the kitchen table ".repeat(8) });
      if (long?.kind !== "text") throw new Error("unreachable");
      expect(long.text.endsWith("…")).toBe(true);
      // Never longer than the prints' © line, so never above the credit's end.
      expect((long.widthPct / 100) * H).toBeLessThanOrEqual(LANDSCAPE_COPYRIGHT_TEXT_MAX_PX + 1e-6);
      // (cut at a word: within a word of the cap)
      expect((long.widthPct / 100) * H).toBeGreaterThan(LANDSCAPE_COPYRIGHT_TEXT_MAX_PX - 60);
      expect(copyrightSlotLayout(profile, "r", { kind: "download", footerText: "  " })).toEqual({ kind: "none" });
    }
  });

  it("is set in the whole card's unturned box — the portrait card, centred on the landscape one", () => {
    const layout = copyrightSlotLayout(getFrameProfile("split"), "r", { kind: "display" });
    const box = copyrightSlotBox(layout, 5 / 7)!;
    expect(box.leftPct).toBeCloseTo((300 / W) * 100, 9);
    expect(box.topPct).toBeCloseTo((-300 / H) * 100, 9);
    expect((box.widthPct / 100) * W).toBeCloseTo(H, 9);
    expect((box.heightPct / 100) * H).toBeCloseTo(W, 9);
    expect(copyrightSlotBox(null, 5 / 7)).toBeNull();
    expect(copyrightSlotBox({ kind: "none" }, 5 / 7)).toBeNull();
  });

  it("nothing else is turned: every other frame's © slot (or none) lays out in the card's own percents, as before", () => {
    for (const t of FRAME_TEMPLATE_VALUES) {
      if ((LANDSCAPE as readonly string[]).includes(t)) continue;
      const p = getFrameProfile(t);
      expect(p.copyrightSlot?.turn, t).toBeUndefined();
      expect(p.copyrightSlot?.markSizePct, t).toBeUndefined();
      for (const surface of [{ kind: "display" } as const, { kind: "download", footerText: "Proxy" } as const]) {
        const layout = copyrightSlotLayout(p, "w", surface);
        expect(copyrightSlotBox(layout, p.orientation === "landscape" ? 5 / 7 : 7 / 5), t).toBeNull();
        if (layout && layout.kind !== "none") expect("turn" in layout, t).toBe(false);
      }
    }
  });
});

describe("CardPreview — the turned slot (the bake's twin)", () => {
  function renderSplit(over: Partial<Parameters<typeof CardPreview>[0]> = {}) {
    return render(
      <CardPreview
        title="Fast"
        cost="{2}{R}"
        cardType="instant"
        colorIdentity={["red"]}
        rulesText="Discard a card, then draw two cards."
        artistCredit="Deruchenko Alexander"
        frameStyle={{ template: "split" }}
        backFace={{ title: "Furious", cost: "{3}{R}{R}", card_type: "sorcery", rules_text: "Furious deals 3 damage to each creature without flying." }}
        brandMark
        {...over}
      />,
    );
  }

  it("display: the mark inside the unturned box, turned 90°, at the slot's anchor — and none in the bottom border", () => {
    const { container } = renderSplit();
    const marks = container.querySelectorAll<HTMLElement>("[data-brand-mark]");
    expect(marks).toHaveLength(1);
    const mark = marks[0];
    expect(mark.dataset.brandMark).toBe("copyright");
    const box = mark.parentElement as HTMLElement;
    expect(box.dataset.copyrightTurn).toBe("90");
    expect(box.style.transform).toBe("rotate(90deg)");
    const expected = copyrightSlotBox(copyrightSlotLayout(getFrameProfile("split"), "r", { kind: "display" }), 5 / 7)!;
    expect(Number.parseFloat(box.style.left)).toBeCloseTo(expected.leftPct, 6);
    expect(Number.parseFloat(box.style.top)).toBeCloseTo(expected.topPct, 6);
    expect(Number.parseFloat(box.style.width)).toBeCloseTo(expected.widthPct, 6);
    expect(Number.parseFloat(box.style.height)).toBeCloseTo(expected.heightPct, 6);
    expect(Number.parseFloat(mark.style.right)).toBeCloseTo(100 - M15_COLLECTOR.rightPct, 6);
  });

  it("a clean preview: the footer text in the turned slot, never beside the credit; the mark is gone", () => {
    const { container } = renderSplit({ brandMark: false, footerWatermark: "Proxy Press" });
    expect(container.querySelector("[data-brand-mark]")).toBeNull();
    const text = container.querySelector<HTMLElement>('[data-copyright-slot="text"]')!;
    expect(text).not.toBeNull();
    expect(text.textContent).toBe("Proxy Press");
    expect((text.parentElement as HTMLElement).dataset.copyrightTurn).toBe("90");
    const footer = container.querySelector<HTMLElement>('[data-testid="card-footer"]')!;
    expect(footer.children).toHaveLength(1);
    expect(footer.textContent).not.toContain("Proxy Press");
  });
});

describe("both renderers draw the turned slot from the one layout", () => {
  it("wire copyrightSlotBox and the quarter turn in the bake and the preview", () => {
    const bake = readFileSync("lib/render/card-image.tsx", "utf8");
    const preview = readFileSync("components/cards/card-preview.tsx", "utf8");
    expect(bake).toContain("box: copyrightSlotBox(copyright, aspect),");
    expect(preview).toContain("box={copyrightSlotBox(copyright, aspect)}");
    for (const src of [bake, preview]) expect(src).toContain("transform: `rotate(${turn}deg)`");
    // The bake reads the anchor's percents against the box's px.
    expect(bake).toContain("frameHeight: copyright.turn ? width : height");
    expect(bake).toContain("frameWidth: copyright.turn ? height : width");
  });
});
