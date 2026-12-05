import { describe, expect, it } from "vitest";
import fixture from "@/tests/unit/cards/fixtures/class-case-oracle.json";
import { CLASS_LAYOUT, caseLayout, caseSections, cardClassCase, classLayout } from "@/lib/cards/class-layout";
import { CLASS_HEADER_PX } from "@/lib/cards/class-art";
import { CLASS_REMINDER } from "@/lib/cards/class-case";
import { isFlavorBarArt } from "@/lib/cards/flavor-bar";
import { getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { blockHeightPx } from "@/lib/cards/rules-layout";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case frames' text column (lib/cards/
// class-layout.ts), measured on print (owner decisions 4 and 5, 2026-12-04):
//   • a Class's reminder is PINNED — 58 px, its bar at 416 on every card;
//   • its levels share ONE size, the same air above and below each level's
//     text, at least CLASS_LAYOUT.minAirPx; every header 100 px, on even
//     rows, with its cost and "Level N";
//   • a Case's three sections share one size, a bar between each two, the
//     block on print's centre row;
//   • the sizes the layout picks for every printed card are print's within
//     a ladder step on average (the fixture's printSizePx).
// ---------------------------------------------------------------------------

type Row = { layout: string; printing: string; oracle: string; printSizePx: number | null };
const cards = (fixture as { cards: Row[] }).cards;
const CLASS = getFrameProfile("class");
const CASE = getFrameProfile("case");
const px = (r: Rect) => ({ y0: (r.topPct / 100) * 2100, y1: ((r.topPct + r.heightPct) / 100) * 2100, x0: (r.leftPct / 100) * 1500, x1: ((r.leftPct + r.widthPct) / 100) * 1500 });

describe("the Class's column", () => {
  it("is drawn only on a frame that declares classText", () => {
    expect(cardClassCase(getFrameProfile("m15"), { rulesText: "Flying" })).toBeNull();
    expect(cardClassCase(CLASS, { rulesText: CLASS_REMINDER })?.sections).toBe("levels");
    expect(cardClassCase(CASE, { rulesText: "X" })?.sections).toBe("solve");
  });

  it("pins the reminder at 58 px and its bar on rows 416–420, whatever the levels' size", () => {
    for (const card of cards.filter((c) => c.layout === "class")) {
      const laid = classLayout(CLASS, { rulesText: card.oracle }, "#000000");
      const reminder = laid.drawing.texts[0]!;
      expect(reminder.sizePx, card.printing).toBe(CLASS_LAYOUT.reminder.sizePx);
      expect(reminder.blocks[0]!.kind === "rules" && reminder.blocks[0]!.lines.length, card.printing).toBe(2);
      const bar = laid.drawing.pieces.find((p) => p.kind === "bar")!;
      expect(isFlavorBarArt(bar.href)).toBe(true);
      expect(px(bar.rect).y0).toBeCloseTo(416, 3);
      expect(px(bar.rect).y1).toBeCloseTo(420, 3);
    }
  });

  it("sets every level at ONE size with the same air round each, headers on even rows, nothing clipped", () => {
    for (const card of cards.filter((c) => c.layout === "class")) {
      const laid = classLayout(CLASS, { rulesText: card.oracle }, "#000000");
      expect(laid.clipped, card.printing).toBe(false);
      expect(laid.airPx, card.printing).toBeGreaterThanOrEqual(CLASS_LAYOUT.minAirPx);
      const headers = laid.drawing.pieces.filter((p) => p.kind === "header");
      expect(headers, card.printing).toHaveLength(2);
      for (const h of headers) {
        const r = px(h.rect);
        expect(Math.round(r.y0) % 2, card.printing).toBe(0);
        expect(r.y1 - r.y0).toBeCloseTo(CLASS_HEADER_PX, 3);
        expect(r.x0).toBeCloseTo(CLASS_LAYOUT.column.left, 3);
        expect(r.x1).toBeCloseTo(CLASS_LAYOUT.column.right, 3);
      }
      const levels = laid.sectionTexts.filter((t) => t !== null);
      expect(levels, card.printing).toHaveLength(3);
      expect(new Set(levels.map((t) => t!.sizePx)), card.printing).toEqual(new Set([laid.sizePx]));
      expect(laid.drawing.values.map((v) => v.value)).toEqual(["Level 2", "Level 3"]);
    }
  });

  it("picks print's size within a ladder step on average over every printed Class", () => {
    const rows = cards.filter((c) => c.layout === "class" && c.printSizePx !== null);
    expect(rows.length).toBeGreaterThanOrEqual(25);
    const err = rows.reduce((sum, c) => sum + Math.abs(classLayout(CLASS, { rulesText: c.oracle }, "#000000").sizePx - c.printSizePx!), 0) / rows.length;
    expect(err).toBeLessThan(2);
  });

  it("a Class with no reminder starts its levels at the column's top, and a long one steps down rather than clip", () => {
    const bare = classLayout(CLASS, { rulesText: "Draw a card.\n{2}: Level 2\nGain 2 life." }, "#000000");
    expect(bare.drawing.pieces.some((p) => p.kind === "bar")).toBe(false);
    const level1 = bare.drawing.texts[0]!;
    expect(px(level1.input.rect).y0).toBeCloseTo(CLASS_LAYOUT.column.top, 3);
    const long = "When this Class enters, you may search your library for a basic land card, reveal it, put it into your hand, then shuffle. ".repeat(3).trim();
    const text = [CLASS_REMINDER, long, "{1}{G}: Level 2", long, "{2}{G}: Level 3", long, "{3}{G}: Level 4", long].join("\n");
    const laid = classLayout(CLASS, { rulesText: text }, "#000000");
    expect(laid.drawing.pieces.filter((p) => p.kind === "header")).toHaveLength(3);
    expect(laid.sizePx).toBeLessThan(56);
  });
});

describe("the Case's column", () => {
  it("draws its three sections at one size with a bar between each two, on print's centre row", () => {
    for (const card of cards.filter((c) => c.layout === "case")) {
      const laid = caseLayout(CASE, { rulesText: card.oracle }, "#000000");
      expect(laid.clipped, card.printing).toBe(false);
      expect(laid.drawing.texts, card.printing).toHaveLength(3);
      expect(new Set(laid.drawing.texts.map((t) => t.sizePx)).size).toBe(1);
      const bars = laid.drawing.pieces.filter((p) => p.kind === "bar");
      expect(bars, card.printing).toHaveLength(2);
      // Each bar between the two sections it divides.
      const texts = laid.drawing.texts.map((t) => px(t.input.rect));
      bars.forEach((bar, i) => {
        const r = px(bar.rect);
        expect(r.y0).toBeGreaterThanOrEqual(texts[i]!.y0);
        expect(r.y1).toBeLessThanOrEqual(texts[i + 1]!.y0);
      });
      // The block's centre near print's row.
      const top = texts[0]!.y0;
      const bottom = texts[2]!.y0 + blockHeightPx(laid.drawing.texts[2]!, "hd");
      expect(Math.abs((top + bottom) / 2 - CLASS_LAYOUT.caseCentreY), card.printing).toBeLessThan(60);
    }
  });

  it("picks print's size within a ladder step on average over every printed Case", () => {
    const rows = cards.filter((c) => c.layout === "case" && c.printSizePx !== null);
    const err = rows.reduce((sum, c) => sum + Math.abs(caseLayout(CASE, { rulesText: c.oracle }, "#000000").sizePx - c.printSizePx!), 0) / rows.length;
    expect(err).toBeLessThan(2);
  });

  it("leaves an empty section out with its bar", () => {
    expect(caseSections("To solve — X.\nSolved — Y.")).toEqual(["To solve — X.", "Solved — Y."]);
    const laid = caseLayout(CASE, { rulesText: "To solve — X.\nSolved — Y." }, "#000000");
    expect(laid.drawing.pieces.filter((p) => p.kind === "bar")).toHaveLength(1);
  });
});
